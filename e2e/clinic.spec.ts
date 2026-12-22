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
  const names = page.getByLabel('Medicine name', { exact: true });
  await names.first().fill('Fictional teaching item');
  await page.getByLabel('Meal timing').selectOption('AFTER_FOOD');
  await page.getByLabel('Medicine instructions').press('Enter');
  await expect(names.nth(1)).toBeFocused();
  await page.getByLabel('Laboratory test').fill('Demo laboratory test');
  await page.getByLabel('Laboratory test').press('Enter');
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
});
