import { expect, test } from '@playwright/test';

test('receptionist reaches the live queue', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByText('Live queue')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Desk' })).toBeVisible();
});

test('opt-in draft autosave pauses on failure and a confirmed draft survives tab closure', async ({ page, context }) => {
  test.setTimeout(45_000);
  await page.goto('/login');
  await page.getByRole('button', { name: 'doctor@dignity.test' }).click();
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByRole('heading', { name: 'Queue' })).toBeVisible();
  const registration = await page.request.post('/api/patients', {
    data: { fullName: 'Fictional Autosave Patient', mobile: '9234567031', sex: 'UNDISCLOSED', ageYears: 31, confirmDuplicate: true },
  });
  expect(registration.ok()).toBeTruthy();
  const { patient } = await registration.json();
  const checkIn = await page.request.post('/api/queue', { data: { patientId: patient.id, chiefComplaint: 'Fictional autosave exercise' } });
  expect(checkIn.ok()).toBeTruthy();
  const { entry } = await checkIn.json();
  const path = `/consult/${entry.visit.id}`;
  const readVisit = async () => (await (await context.request.get(`/api/visits/${entry.visit.id}`)).json()).visit;
  await page.goto(path);
  await page.getByRole('button', { name: 'Start consultation' }).click();
  const diagnosis = page.getByRole('textbox', { name: 'Diagnosis', exact: true });
  await diagnosis.fill('Fictional unfinished finding');
  await expect(page.getByText('Unsaved changes.', { exact: true })).toBeVisible();
  const reloadWarning = page.waitForEvent('dialog').then(async (dialog) => {
    expect(dialog.type()).toBe('beforeunload');
    await dialog.dismiss();
  });
  await page.evaluate(() => { setTimeout(() => window.location.reload(), 0); });
  await reloadWarning;
  await expect(diagnosis).toHaveValue('Fictional unfinished finding');
  expect((await readVisit()).consultation).toBeNull();

  const preference = page.getByRole('checkbox', { name: 'Automatically save unfinished drafts for this visit' });
  await page.route(`**/api/visits/${entry.visit.id}/consultation`, (route) => route.abort(), { times: 1 });
  await preference.check();
  await expect(page.getByRole('alert').filter({ hasText: 'Automatic draft saving stopped' })).toBeVisible();
  await expect(preference).not.toBeChecked();
  await expect(diagnosis).toHaveValue('Fictional unfinished finding');
  expect((await readVisit()).consultation).toBeNull();

  // A rejected autosave must not replay in the background after sign-in.
  expect((await page.request.post('/api/auth/logout')).ok()).toBeTruthy();
  await preference.check();
  const signIn = page.getByRole('dialog', { name: 'Sign in to continue' });
  await signIn.getByLabel('Password').fill('Clinic#2026');
  await signIn.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(/^Signed in again/)).toBeVisible();
  await expect(preference).not.toBeChecked();
  await expect(diagnosis).toHaveValue('Fictional unfinished finding');
  expect((await readVisit()).consultation).toBeNull();

  await preference.check();
  await expect(page.getByText(/^Draft saved to clinic/)).toBeVisible();
  const saved = await readVisit();
  expect(saved.consultation).toMatchObject({ status: 'DRAFT', diagnosis: 'Fictional unfinished finding' });
  expect(saved.prescriptions.some((item: { status: string }) => item.status === 'APPROVED')).toBe(false);
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(path);
  await expect(reopened.getByRole('textbox', { name: 'Diagnosis', exact: true })).toHaveValue('Fictional unfinished finding');
  await expect(reopened.getByRole('checkbox', { name: 'Automatically save unfinished drafts for this visit' })).not.toBeChecked();
  await reopened.getByRole('button', { name: 'Review prescription' }).click();
  await reopened.getByRole('button', { name: 'Approve and complete' }).click();
  await expect(reopened.getByText(/^Record approved/)).toBeVisible();
});

test('doctor opens today’s board', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'doctor@dignity.test' }).click();
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByText('Live queue')).toBeVisible();
  await expect(page.getByText(/^Waiting: \d+/)).toBeVisible();
});

test('switching patients at the desk clears visit details', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByRole('heading', { name: 'Desk' })).toBeVisible();
  const search = page.getByRole('combobox', { name: 'Find a patient' });
  await search.fill('Suresh Patil');
  await expect(page.getByRole('option', { name: /Suresh Patil/ })).toBeVisible();
  await search.press('ArrowDown');
  await search.press('Enter');
  await page.getByLabel('Reason for visit').fill('Fictional note for the first patient');
  await page.getByLabel('BP systolic').fill('128');
  await page.getByLabel('Emergency priority').check();
  await search.fill('Asha More');
  await page.getByRole('option', { name: /Asha More/ }).click();
  await expect(page.getByLabel('Reason for visit')).toHaveValue('');
  await expect(page.getByLabel('BP systolic')).toHaveValue('');
  await expect(page.getByLabel('Emergency priority')).not.toBeChecked();
});

test('reception registers, sees the live queue after reconnect, and records repeat vitals', async ({ browser, page, context }) => {
  test.setTimeout(45_000);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByText('Live queue', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'New patient' }).click();
  const name = 'Fictional Phase Five Desk';
  await page.getByLabel('Full name (required)').fill(name);
  await page.getByLabel('Mobile (required)').fill('+91 92345 67211');
  await page.getByLabel('Age, if date of birth is unknown').fill('35');
  await page.getByRole('navigation').getByRole('link', { name: 'Patients', exact: true }).first().click();
  await page.getByRole('dialog', { name: 'Leave patient details?' }).getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByLabel('Mobile (required)')).toHaveValue('+91 92345 67211');
  await page.getByRole('button', { name: 'Create patient' }).click();
  await expect(page.getByText(/registered · DG-/)).toBeVisible();
  await page.getByLabel('Reason for visit').fill('Fictional repeat readings');
  await page.getByLabel('BP systolic').fill('122');
  await page.getByLabel('BP diastolic').fill('78');
  await page.getByRole('button', { name: 'Add for today' }).click();
  const row = page.getByRole('article', { name: `Queue entry for ${name}` });
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Record vitals' }).click();
  const repeat = page.getByRole('dialog', { name: 'Record another reading' });
  await repeat.getByLabel('Pulse (bpm)').fill('77');
  await repeat.getByRole('button', { name: 'Save new reading' }).click();
  await expect(page.getByText(/Previous readings retained/)).toBeVisible();
  const secondDesk = await browser.newContext();
  try {
    const base = new URL(page.url()).origin;
    const login = await secondDesk.request.post(`${base}/api/auth/login`, { data: { email: 'reception@dignity.test', password: 'Clinic#2026' } });
    expect(login.ok()).toBeTruthy();
    const found = await secondDesk.request.get(`${base}/api/patients?q=9234567211`);
    const patient = (await found.json()).patients[0];
    const list = await secondDesk.request.get(`${base}/api/queue`);
    const entry = (await list.json()).entries.find((item: { visit: { patient: { id: string } } }) => item.visit.patient.id === patient.id);
    await context.setOffline(true);
    await expect(page.getByText('Offline', { exact: true })).toBeVisible();
    expect((await secondDesk.request.patch(`${base}/api/queue/${entry.id}`, { data: { status: 'NO_SHOW', reason: 'Fictional offline handoff' } })).ok()).toBeTruthy();
    await context.setOffline(false);
    await expect(row.getByText('No show', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
    await expect(page.getByText('Closed visits', { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 750 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await secondDesk.close();
  }
});

test('laboratory upload failure can be retried and reviewed history stays searchable', async ({ browser, page }) => {
  test.setTimeout(45_000);
  const name = 'Fictional Phase Five Laboratory';
  await page.goto('/login');
  await page.getByRole('button', { name: 'doctor@dignity.test' }).click();
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByRole('heading', { name: 'Queue', exact: true })).toBeVisible();
  const patientResponse = await page.request.post('/api/patients', { data: { fullName: name, mobile: '9234567212', sex: 'UNDISCLOSED', ageYears: 27, confirmDuplicate: true } });
  expect(patientResponse.ok()).toBeTruthy();
  const { patient } = await patientResponse.json();
  const queued = await page.request.post('/api/queue', { data: { patientId: patient.id, chiefComplaint: 'Fictional lab workflow' } });
  expect(queued.ok()).toBeTruthy();
  const { entry } = await queued.json();
  expect((await page.request.post(`/api/queue/${entry.id}/start`)).ok()).toBeTruthy();
  expect((await page.request.post(`/api/visits/${entry.visit.id}/finalize`, { data: { labTests: ['Fictional Phase Five Order'] } })).ok()).toBeTruthy();
  const labor = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    expect((await labor.request.post('/api/auth/login', { data: { email: 'lab@dignity.test', password: 'Clinic#2026' } })).ok()).toBeTruthy();
    const labPage = await labor.newPage();
    await labPage.goto('/labs');
    await labPage.getByRole('textbox', { name: 'Find laboratory orders' }).fill(patient.patientCode);
    await expect(labPage.getByRole('link', { name, exact: true })).toBeVisible();
    const file = labPage.getByLabel('Report file for Fictional Phase Five Order');
    await file.setInputFiles({ name: 'fictional-phase-five.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% Fictional fixture\n%%EOF') });
    await labPage.route('**/api/lab-orders/*/report', (route) => route.abort(), { times: 1 });
    await labPage.getByRole('button', { name: 'Upload report' }).click();
    await expect(labPage.getByRole('alert').filter({ hasText: 'Upload was not confirmed' })).toBeVisible();
    await labPage.getByRole('button', { name: 'Upload report' }).click();
    await expect(labPage.getByText('awaiting review', { exact: false }).first()).toBeVisible();
    await page.goto(`/labs?patientId=${patient.id}`);
    await page.getByRole('button', { name: 'Mark this report reviewed' }).click();
    await expect(page.getByText(/Reviewed: fictional-phase-five\.pdf/)).toBeVisible();
    await labPage.getByRole('combobox', { name: 'Worklist' }).selectOption('reviewed');
    await expect(labPage.getByRole('link', { name: 'fictional-phase-five.pdf' })).toBeVisible();
    await labPage.setViewportSize({ width: 320, height: 750 });
    expect(await labPage.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await labor.close();
  }
});

test('admin creates and edits a staff role and manages catalogue labels', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'admin@dignity.test' }).click();
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  const staffForm = page.locator('form').filter({ has: page.getByRole('button', { name: 'Add staff', exact: true }) });
  await staffForm.getByRole('textbox', { name: 'Name', exact: true }).fill('Fictional Phase Five Staff');
  await staffForm.getByRole('textbox', { name: 'Email', exact: true }).fill('phase-five-staff@dignity.test');
  await page.getByLabel('Initial password').fill('Fictional#2026');
  await page.getByRole('button', { name: 'Add staff', exact: true }).click();
  await expect(page.getByText('Staff account created.')).toBeVisible();
  await page.getByRole('button', { name: 'Edit Fictional Phase Five Staff' }).click();
  await page.getByRole('combobox', { name: 'Role', exact: true }).selectOption('LAB');
  await page.getByRole('button', { name: 'Save staff changes' }).click();
  await expect(page.getByText('Updated Fictional Phase Five Staff.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Medicines', exact: true }).fill('Fictional Phase Five Label');
  await page.getByRole('button', { name: 'Save suggestions' }).click();
  await expect(page.getByText('Suggestions saved.')).toBeVisible();
});

test('doctor reviews, approves and retrieves a prescription from history', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'doctor@dignity.test' }).click();
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByRole('heading', { name: 'Queue' })).toBeVisible();
  for (const [kind, label] of [
    ['SYMPTOM', 'Fictional fever'], ['DIAGNOSIS', 'Fictional diagnosis entry'],
    ['MEDICINE', 'Fictional Brand | Fictional teaching item | 10 mg'], ['LAB_TEST', 'Demo laboratory test'],
  ]) {
    expect((await page.request.put(`/api/catalogue/${kind}`, { data: { labels: [label] } })).ok()).toBeTruthy();
  }
  expect((await page.request.post('/api/prescription-templates', {
    data: { name: 'Fictional teaching template', items: [{ medicineName: 'Fictional template item' }], advice: null },
  })).ok()).toBeTruthy();

  const patientResponse = await page.request.post('/api/patients', {
    data: {
      fullName: 'Browser Test — Fictional Patient',
      mobile: '9234567011',
      sex: 'UNDISCLOSED',
      ageYears: 32,
      confirmDuplicate: true,
    },
  });
  expect(patientResponse.ok()).toBeTruthy();
  const { patient } = await patientResponse.json();
  const checkIn = await page.request.post('/api/queue', { data: {
    patientId: patient.id,
    chiefComplaint: 'Fictional browser test',
    vitals: { systolic: 122, diastolic: 78, pulse: 76 },
  } });
  expect(checkIn.ok()).toBeTruthy();
  const { entry } = await checkIn.json();
  await page.getByRole('link', { name: `Open chart for ${patient.fullName}` }).click();
  await expect(page.getByRole('combobox', { name: 'Chief complaint', exact: true })).toHaveValue('Fictional browser test');
  await expect(page.getByRole('complementary', { name: 'Patient and visit context' }).getByText('122/78 · 76 bpm')).toBeVisible();
  await page.getByRole('button', { name: 'Start consultation' }).click();
  const selectSuggestion = async (name: string, partial: string, suggestion: string) => {
    const input = page.getByRole('combobox', { name, exact: true });
    await input.fill(partial);
    await expect(page.getByRole('option', { name: suggestion, exact: true })).toBeVisible();
    await input.press('ArrowDown');
    await input.press('Enter');
  };
  await page.getByRole('combobox', { name: 'Find a symptom', exact: true }).focus();
  await page.getByRole('option', { name: 'Fictional fever', exact: true }).click();
  await page.getByLabel('Duration for this symptom').fill('2 days');
  await page.getByRole('button', { name: 'Add symptom' }).click();
  await expect(page.getByRole('textbox', { name: 'Symptoms', exact: true })).toHaveValue('Fictional fever — 2 days');
  await selectSuggestion('Find a diagnosis', 'diagnosis e', 'Fictional diagnosis entry');
  const diagnosis = page.getByRole('textbox', { name: 'Diagnosis', exact: true });
  await expect(diagnosis).toHaveValue('Fictional diagnosis entry');
  await diagnosis.fill('Fictional diagnosis');
  const historyButton = page.getByRole('button', { name: 'Patient history' });
  await historyButton.click();
  const history = page.getByRole('dialog', { name: 'Patient history' });
  await expect(history.getByText(patient.fullName)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(historyButton).toBeFocused();
  for (const width of [320, 375, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 760 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 700 });
  await page.getByRole('navigation', { name: 'Consultation sections' }).getByRole('button', { name: 'Prescription' }).click();
  await expect(page.getByRole('heading', { name: 'Prescription', exact: true })).toBeFocused();
  const optionalMedicine = page.getByText('Formulation, route and quantity', { exact: true }).first();
  await expect(page.getByLabel('Route', { exact: true }).first()).not.toBeVisible();
  await optionalMedicine.press('Enter');
  await expect(page.getByLabel('Route', { exact: true }).first()).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await diagnosis.press('End');
  await page.getByRole('navigation').getByRole('link', { name: 'Patients', exact: true }).first().click();
  const warning = page.getByRole('dialog', { name: 'Leave consultation?' });
  await expect(warning).toBeVisible();
  await warning.getByRole('button', { name: 'Keep editing' }).click();
  await expect(diagnosis).toHaveValue('Fictional diagnosis');
  await expect(diagnosis).toBeFocused();
  const names = page.getByLabel('Medicine name', { exact: true });
  await selectSuggestion('Medicine name', 'Fictional Brand', 'Fictional Brand | Fictional teaching item | 10 mg');
  await expect(page.getByLabel('Brand (optional)', { exact: true })).toHaveValue('Fictional Brand');
  await expect(page.getByLabel('Strength', { exact: true })).toHaveValue('10 mg');
  await expect(page.getByLabel('Dose', { exact: true })).toHaveValue('');
  await page.getByText('Examination, clinical notes and treatment plan', { exact: true }).click();
  await page.getByLabel('Examination', { exact: true }).fill('Fictional examination finding');
  await page.getByLabel('Meal timing').selectOption('AFTER_FOOD');
  await page.getByLabel('Medicine instructions').press('Enter');
  await expect(names.nth(1)).toBeFocused();
  await selectSuggestion('Laboratory test', 'laboratory', 'Demo laboratory test');
  await page.getByText('Clinic prescription templates', { exact: true }).click();
  await page.getByLabel('Search templates').fill('teaching');
  await page.getByRole('combobox', { name: 'Choose a template', exact: true }).selectOption({ label: 'Fictional teaching template' });
  await expect(page.getByText('Template preview')).toBeVisible();
  await page.getByRole('button', { name: 'Add template medicines' }).click();
  await expect(names.first()).toHaveValue('Fictional teaching item');
  await expect(names.nth(1)).toHaveValue('Fictional template item');
  await page.getByRole('button', { name: 'Move medicine 2 up' }).click();
  await expect(names.first()).toHaveValue('Fictional template item');
  await page.getByRole('button', { name: 'Remove medicine' }).first().click();
  await page.getByLabel('Follow-up date').fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));

  // Revoke the cookie on the server while leaving the editor open and unsaved.
  expect((await page.request.post('/api/auth/logout')).ok()).toBeTruthy();
  await page.getByRole('button', { name: 'Save draft' }).click();
  const signIn = page.getByRole('dialog', { name: 'Sign in to continue' });
  await signIn.getByLabel('Password').fill('Clinic#2026');
  await signIn.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Signed in again.', { exact: false })).toBeVisible();
  await expect(names.first()).toHaveValue('Fictional teaching item');
  const unsaved = await page.request.get(`/api/visits/${entry.visit.id}`);
  expect((await unsaved.json()).visit.consultation).toBeNull();
  const savePath = `**/api/visits/${entry.visit.id}/consultation`;
  await page.route(savePath, (route) => route.abort(), { times: 1 });
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(names.first()).toHaveValue('Fictional teaching item');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(names.first()).toHaveValue('Fictional teaching item');
  await expect(page.getByLabel('Brand (optional)', { exact: true }).first()).toHaveValue('Fictional Brand');
  await page.getByRole('button', { name: 'Review prescription' }).click();
  const review = page.getByRole('dialog', { name: 'Review prescription' });
  await expect(review.getByText('Examination findings: Fictional examination finding')).toBeVisible();
  await expect(review.getByText('After food')).toBeVisible();
  await expect(review.getByText('Tests: Demo laboratory test')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show payment QR' })).toHaveCount(0);
  await review.getByRole('button', { name: 'Approve and complete' }).click();
  await expect(page.getByRole('link', { name: 'Print prescription v1' })).toBeVisible();
  await page.getByRole('button', { name: 'Show payment QR' }).click();
  await expect(page.getByText('Online lab payment is not set up. Please check with the lab.')).toBeVisible();
  await page.getByRole('button', { name: 'Correct record' }).click();
  await diagnosis.fill('Corrected fictional diagnosis');
  await page.getByLabel('Reason for the correction').fill('Fictional wording correction');
  await page.getByRole('button', { name: 'Review correction' }).click();
  await review.getByRole('button', { name: 'Approve correction' }).click();
  await expect(page.getByRole('link', { name: 'Print prescription v2' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Print prescription v1' })).toBeVisible();
  await page.getByRole('link', { name: 'Full profile' }).click();
  const pdfLink = page.getByRole('link', { name: 'Prescription v1', exact: true });
  await expect(pdfLink).toBeVisible();
  const pdfPath = await pdfLink.getAttribute('href');
  expect(pdfPath).toBeTruthy();
  const pdf = await page.request.get(pdfPath!);
  expect(pdf.headers()['content-type']).toContain('application/pdf');

  await page.setViewportSize({ width: 320, height: 700 });
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.goto('/tasks');
  const followUp = page.getByRole('listitem').filter({ has: page.locator(`a[href="/patients/${patient.id}"]`) });
  await followUp.getByRole('button', { name: 'Cancel follow-up' }).click();
  const cancellation = page.getByRole('dialog', { name: 'Cancel follow-up' });
  await cancellation.getByLabel('Cancellation reason').fill('Fictional follow-up cancelled');
  await cancellation.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(followUp).toHaveCount(0);

  const second = await page.request.post('/api/patients', {
    data: { fullName: 'Second Fictional Patient', mobile: '9234567012', sex: 'UNDISCLOSED', ageYears: 27, confirmDuplicate: true },
  });
  expect(second.ok()).toBeTruthy();
  const secondId = (await second.json()).patient.id;
  expect((await page.request.post('/api/queue', {
    data: { patientId: secondId, chiefComplaint: 'Second fictional complaint' },
  })).ok()).toBeTruthy();
  await page.getByRole('navigation').getByRole('link', { name: 'Today', exact: true }).first().click();
  await page.getByRole('link', { name: 'Open chart for Second Fictional Patient' }).click();
  await expect(page.getByRole('heading', { name: 'Second Fictional Patient' })).toBeVisible();
  await expect(page.getByText('Corrected fictional diagnosis')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Print prescription v1' })).toHaveCount(0);
});
