import { expect, test } from '@playwright/test';

test('receptionist reaches the live queue', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByText('Live queue')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Desk' })).toBeVisible();
});

test('doctor opens today’s board', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'doctor@dignity.test' }).click();
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByText('Live queue')).toBeVisible();
  await expect(page.getByText('Waiting')).toBeVisible();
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

test('doctor reviews, approves and retrieves a prescription from history', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'doctor@dignity.test' }).click();
  await page.getByRole('button', { name: 'Enter clinic' }).click();
  await expect(page.getByRole('heading', { name: 'Queue' })).toBeVisible();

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
  const checkIn = await page.request.post('/api/queue', { data: { patientId: patient.id, chiefComplaint: 'Fictional browser test' } });
  expect(checkIn.ok()).toBeTruthy();
  const { entry } = await checkIn.json();
  await page.goto(`/consult/${entry.visit.id}`);
  await page.getByRole('button', { name: 'Start consultation' }).click();
  await page.getByLabel('Diagnosis', { exact: true }).fill('Fictional diagnosis');
  await page.getByRole('navigation').getByRole('link', { name: 'Patients', exact: true }).first().click();
  const warning = page.getByRole('dialog', { name: 'Leave consultation?' });
  await expect(warning).toBeVisible();
  await warning.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByLabel('Diagnosis', { exact: true })).toHaveValue('Fictional diagnosis');
  await expect(page.getByLabel('Diagnosis', { exact: true })).toBeFocused();
  const names = page.getByLabel('Medicine name', { exact: true });
  await names.first().fill('Fictional teaching item');
  await page.getByLabel('Meal timing').selectOption('AFTER_FOOD');
  await page.getByLabel('Medicine instructions').press('Enter');
  await expect(names.nth(1)).toBeFocused();
  await page.getByLabel('Laboratory test').fill('Demo laboratory test');
  await page.getByLabel('Laboratory test').press('Enter');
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
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Review prescription' }).click();
  const review = page.getByRole('dialog', { name: 'Review prescription' });
  await expect(review.getByText('After food')).toBeVisible();
  await expect(review.getByText('Tests: Demo laboratory test')).toBeVisible();
  await review.getByRole('button', { name: 'Approve and complete' }).click();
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
});
