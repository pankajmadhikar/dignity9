import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { addDays, clinicToday, DEFAULT_ALERT_RULES } from '../src/utils/domain';
import { hashPassword, prisma } from '../src/lib';
import { processFollowUpReminder } from '../src/jobs/reminders';
import { dispatchDueReminders } from '../src/jobs/reminder-dispatch';

const app = createApp();
const password = 'Clinic#2026';

async function resetDatabase() {
  const rows = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;
  if (!rows.length) return;
  const names = rows.map((row) => `"${row.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);
}

async function fixture() {
  await resetDatabase();
  const passwordHash = await hashPassword(password);
  const clinic = await prisma.clinic.create({ data: { name: 'Test Clinic', timezone: 'Asia/Kolkata' } });
  const other = await prisma.clinic.create({ data: { name: 'Other Clinic', timezone: 'Asia/Kolkata' } });
  const doctor = await prisma.user.create({
    data: { clinicId: clinic.id, email: 'doctor@test.clinic', name: 'Dr Test', role: 'DOCTOR', passwordHash },
  });
  const reception = await prisma.user.create({
    data: { clinicId: clinic.id, email: 'reception@test.clinic', name: 'Reception', role: 'RECEPTIONIST', passwordHash },
  });
  const lab = await prisma.user.create({
    data: { clinicId: clinic.id, email: 'lab@test.clinic', name: 'Lab', role: 'LAB', passwordHash },
  });
  await prisma.user.create({
    data: { clinicId: clinic.id, email: 'admin@test.clinic', name: 'Admin', role: 'ADMIN', passwordHash },
  });
  const outsider = await prisma.user.create({
    data: { clinicId: other.id, email: 'outsider@test.clinic', name: 'Outsider', role: 'DOCTOR', passwordHash },
  });
  await prisma.alertRule.createMany({
    data: DEFAULT_ALERT_RULES.map((rule) => ({ ...rule, clinicId: clinic.id, isActive: true })),
  });
  return { clinic, doctor, reception, lab, outsider };
}

async function login(email: string) {
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/login').send({ email, password });
  expect(response.status).toBe(200);
  return agent;
}

describe('clinic access boundaries', () => {
  beforeEach(async () => {
    await fixture();
  });

  it('requires a signed-in staff member', async () => {
    const response = await request(app).get('/api/patients');
    expect(response.status).toBe(401);
  });

  it('searches one clinic catalogue category with a literal, bounded partial match', async () => {
    const doctor = await login('doctor@test.clinic');
    const desk = await login('reception@test.clinic');
    const other = await login('outsider@test.clinic');
    const labels = Array.from({ length: 14 }, (_, index) => `Training tablet ${index}`);
    await doctor.put('/api/catalogue/MEDICINE').send({ labels }).expect(204);
    await doctor.put('/api/catalogue/SYMPTOM').send({ labels: ['Training complaint'] }).expect(204);
    const search = '/api/catalogue?kind=MEDICINE&q=TRAIN';
    await desk.get(search).expect(403);
    expect((await other.get(search).expect(200)).body.entries).toEqual([]);
    const { entries } = (await doctor.get(search).expect(200)).body;
    expect(entries).toHaveLength(12);
    expect(entries.every((entry: { kind: string }) => entry.kind === 'MEDICINE')).toBe(true);
    expect((await doctor.get('/api/catalogue?kind=MEDICINE&q=%25%25').expect(200)).body.entries).toEqual([]);
    expect((await doctor.get('/api/catalogue').expect(200)).body.entries).toHaveLength(15);
    await doctor.get('/api/catalogue?kind=MEDICINE&q=x').expect(400);
  });

  it('warns before creating a duplicate patient', async () => {
    const desk = await login('reception@test.clinic');
    const first = await desk.post('/api/patients').send({
      fullName: 'Suresh Patil',
      sex: 'MALE',
      mobile: '9876543210',
      ageYears: 58,
    });
    expect(first.status).toBe(201);
    const duplicate = await desk.post('/api/patients').send({
      fullName: 'S. Patil',
      sex: 'MALE',
      mobile: '9876543210',
      ageYears: 40,
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.details.duplicates[0].patientCode).toBe(first.body.patient.patientCode);
  });

  it('serializes duplicate registration and gives different patients different codes', async () => {
    const desk = await login('reception@test.clinic');
    const registration = { fullName: 'Fictional Desk Patient', sex: 'UNDISCLOSED', mobile: '9234567050', ageYears: 30 };
    const responses = await Promise.all([desk.post('/api/patients').send(registration), desk.post('/api/patients').send(registration)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(responses.find(({ status }) => status === 409)?.body.details.duplicates).toHaveLength(1);
    const different = await Promise.all(['9234567051', '9234567052'].map((mobile) =>
      desk.post('/api/patients').send({ ...registration, mobile }).expect(201)));
    expect(new Set(different.map(({ body }) => body.patient.patientCode)).size).toBe(2);
  });

  it('appends desk vitals to the matching open visit and rejects stale queue moves', async () => {
    const desk = await login('reception@test.clinic');
    const doctor = await login('doctor@test.clinic');
    const lab = await login('lab@test.clinic');
    const outsider = await login('outsider@test.clinic');
    const patientIds = await Promise.all(['9234567053', '9234567054'].map(async (mobile) =>
      (await desk.post('/api/patients').send({ fullName: `Fictional ${mobile}`, mobile, sex: 'UNDISCLOSED', ageYears: 30 }).expect(201)).body.patient.id));
    const first = (await desk.post('/api/queue').send({ patientId: patientIds[0], chiefComplaint: 'Fictional check', vitals: { pulse: 72 } }).expect(201)).body.entry;
    await desk.post('/api/queue').send({ patientId: patientIds[1], chiefComplaint: 'Fictional check' }).expect(201);
    const path = `/api/visits/${first.visit.id}/vitals`;
    await desk.post(path).send({ patientId: patientIds[1], pulse: 75 }).expect(409);
    await desk.post(path).send({ patientId: patientIds[0], spo2: 150 }).expect(400);
    await lab.post(path).send({ patientId: patientIds[0], pulse: 75 }).expect(403);
    await outsider.post(path).send({ pulse: 75 }).expect(404);
    await desk.post(path).send({ patientId: patientIds[0], pulse: 75 }).expect(201);
    const move = { direction: 'down', reason: 'Fictional movement', expectedUpdatedAt: first.updatedAt };
    await desk.post(`/api/queue/${first.id}/reorder`).send(move).expect(200);
    await desk.post(`/api/queue/${first.id}/reorder`).send(move).expect(409);
    await doctor.post(`/api/queue/${first.id}/start`).expect(200);
    await desk.post(path).send({ patientId: patientIds[0], pulse: 76 }).expect(409);
    const chart = (await doctor.get(`/api/visits/${first.visit.id}`).expect(200)).body.visit;
    expect(chart.vitals.map(({ pulse }: { pulse: number }) => pulse)).toEqual([75, 72]);
  });

  it('updates staff access transactionally and invalidates previous sessions', async () => {
    const admin = await login('admin@test.clinic');
    const lab = await login('lab@test.clinic');
    const desk = await login('reception@test.clinic');
    const { users } = (await admin.get('/api/users').expect(200)).body;
    await desk.patch(`/api/users/${users[0].id}`).send({ role: 'ADMIN' }).expect(403);
    const own = users.find(({ email }: { email: string }) => email === 'admin@test.clinic');
    const target = users.find(({ email }: { email: string }) => email === 'lab@test.clinic');
    await admin.patch(`/api/users/${own.id}`).send({ role: 'LAB' }).expect(400);
    await admin.patch(`/api/users/${target.id}`).send({ role: 'RECEPTIONIST', name: 'Fictional New Desk' }).expect(200);
    await lab.get('/api/auth/me').expect(401);
    expect((await (await login('lab@test.clinic')).get('/api/auth/me').expect(200)).body.user.role).toBe('RECEPTIONIST');
    await desk.get('/api/prescription-templates').expect(403);
    await admin.get('/api/prescription-templates').expect(200);
    await admin.post('/api/prescription-templates').send({ name: 'Fictional', items: [] }).expect(403);
  });

  it('keeps diagnosis from the receptionist and blocks prescription approval', async () => {
    const desk = await login('reception@test.clinic');
    const doctor = await login('doctor@test.clinic');
    const created = await desk.post('/api/patients').send({
      fullName: 'Asha More',
      sex: 'FEMALE',
      mobile: '9123456780',
      dateOfBirth: '1980-09-02',
    });
    const queued = await desk.post('/api/queue').send({
      patientId: created.body.patient.id,
      chiefComplaint: 'Giddiness since morning',
      vitals: { systolic: 186, diastolic: 110, pulse: 96 },
    });
    expect(queued.status).toBe(201);
    expect(queued.body.entry.visit.patient.fullName).toBe('Asha More');

    const forbidden = await desk.post(`/api/visits/${queued.body.entry.visitId ?? queued.body.entry.visit.id}/finalize`).send({
      diagnosis: 'Hypertension',
      items: [{ medicineName: 'Telmisartan', strength: '40 mg', frequency: '1-0-0' }],
    });
    expect(forbidden.status).toBe(403);

    const visitId = queued.body.entry.visit.id;
    const started = await doctor.post(`/api/queue/${queued.body.entry.id}/start`);
    expect(started.status).toBe(200);
    const finalized = await doctor.post(`/api/visits/${visitId}/finalize`).send({
      diagnosis: 'Hypertensive urgency — clinical review',
      symptoms: 'Giddiness',
      items: [{ medicineName: 'Amlodipine', strength: '5 mg', dosage: '1 tablet', frequency: '1-0-0', duration: '7 days' }],
      followUpDate: addDays(clinicToday(), 2),
    });
    expect(finalized.status).toBe(200);
    const prescription = finalized.body.prescriptions.find((item: { status: string }) => item.status === 'APPROVED');
    expect(prescription).toBeTruthy();

    const deskView = await desk.get(`/api/visits/${visitId}`);
    expect(deskView.body.access).toBe('operational');
    expect(deskView.body.visit.consultation).toBeNull();
    expect(deskView.body.visit.prescriptions[0].items).toBeUndefined();

    const pdf = await doctor.get(`/api/prescriptions/${prescription.id}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.body.slice(0, 4).toString()).toBe('%PDF');
  });

  it('stops a doctor from running two consultations at once', async () => {
    const desk = await login('reception@test.clinic');
    const doctor = await login('doctor@test.clinic');
    const ids: string[] = [];
    for (const [name, mobile] of [
      ['Ramesh Iyer', '9345612780'],
      ['Kavita Desai', '9012345678'],
    ] as const) {
      const patient = await desk.post('/api/patients').send({ fullName: name, sex: 'MALE', mobile, ageYears: 40 });
      const queued = await desk.post('/api/queue').send({ patientId: patient.body.patient.id, chiefComplaint: 'Fever and cough' });
      ids.push(queued.body.entry.id);
    }
    expect((await doctor.post(`/api/queue/${ids[0]}/start`)).status).toBe(200);
    const second = await doctor.post(`/api/queue/${ids[1]}/start`);
    expect(second.status).toBe(409);
  });

  it('associates a report only with the ordered patient', async () => {
    const desk = await login('reception@test.clinic');
    const doctor = await login('doctor@test.clinic');
    const lab = await login('lab@test.clinic');
    const outsider = await login('outsider@test.clinic');
    const patientA = await desk.post('/api/patients').send({ fullName: 'Imran Shaikh', sex: 'MALE', mobile: '9988776655', ageYears: 34 });
    const patientB = await desk.post('/api/patients').send({ fullName: 'Kavita Desai', sex: 'FEMALE', mobile: '9012345678', ageYears: 29 });
    const queued = await desk.post('/api/queue').send({
      patientId: patientA.body.patient.id,
      chiefComplaint: 'Fatigue and thirst',
    });
    const visitId = queued.body.entry.visit.id;
    await doctor.post(`/api/queue/${queued.body.entry.id}/start`);
    const finalized = await doctor.post(`/api/visits/${visitId}/finalize`).send({
      diagnosis: 'Check glucose',
      labTests: ['Fasting blood glucose'],
      items: [],
    });
    const orderId = finalized.body.labOrders[0].id;
    const file = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    expect((await lab.get('/api/labs').query({ q: visitId, patientId: patientA.body.patient.id }).expect(200)).body.orders[0].id).toBe(orderId);
    expect((await lab.get('/api/labs').query({ q: '+91 99887 76655' }).expect(200)).body.orders[0].id).toBe(orderId);
    expect((await lab.get('/api/labs').query({ q: visitId, patientId: patientB.body.patient.id }).expect(200)).body.orders).toEqual([]);
    await lab.post(`/api/lab-orders/${orderId}/report`).field('patientId', patientB.body.patient.id)
      .attach('file', file, { filename: 'glucose.pdf', contentType: 'application/pdf' }).expect(409);
    await lab.post(`/api/lab-orders/${orderId}/report`).attach('file', Buffer.from('invalid signature'), {
      filename: 'wrong.pdf', contentType: 'application/pdf',
    }).expect(400);
    await lab.post(`/api/lab-orders/${orderId}/report`).attach('file', Buffer.alloc(10 * 1024 * 1024 + 1), {
      filename: 'too-large.pdf', contentType: 'application/pdf',
    }).expect(400);
    const uploaded = await lab
      .post(`/api/lab-orders/${orderId}/report`)
      .attach('file', file, { filename: 'glucose.pdf', contentType: 'application/pdf' })
      .field('laboratory', 'City Lab');
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.report.patientId).toBe(patientA.body.patient.id);
    const reportId = uploaded.body.report.id;
    const admin = await login('admin@test.clinic');
    await desk.get(`/api/lab-reports/${reportId}/file`).expect(404);
    await lab.get(`/api/lab-reports/${reportId}/file`).expect(200);
    await doctor.get(`/api/lab-reports/${reportId}/file`).expect(200);
    await admin.get(`/api/lab-reports/${reportId}/file`).expect(200);
    await lab.get('/api/tasks').expect(403);
    await lab.get('/api/dashboard').expect(403);
    await expect(prisma.labReport.update({
      where: { id: reportId }, data: { patientId: patientB.body.patient.id },
    })).rejects.toMatchObject({ code: 'P2003' });
    // The SQL migration also rejects an ordered report with no visit.
    await expect(prisma.labReport.update({
      where: { id: reportId }, data: { visitId: null },
    })).rejects.toThrow();
    const issued = finalized.body.prescriptions[0];
    await expect(prisma.prescription.create({
      data: { visitId, doctorId: issued.doctorId, version: issued.version },
    })).rejects.toMatchObject({ code: 'P2002' });

    const again = await lab
      .post(`/api/lab-orders/${orderId}/report`)
      .attach('file', file, { filename: 'glucose.pdf', contentType: 'application/pdf' });
    expect(again.status).toBe(409);

    const chartA = await doctor.get(`/api/patients/${patientA.body.patient.id}`);
    const chartB = await doctor.get(`/api/patients/${patientB.body.patient.id}`);
    expect(chartA.body.labOrders.some((order: { reports: unknown[] }) => order.reports.length === 1)).toBe(true);
    expect(chartB.body.labOrders).toHaveLength(0);

    const crossed = await outsider.get(`/api/patients/${patientA.body.patient.id}`);
    expect(crossed.status).toBe(404);
    const crossedFile = await outsider.get(`/api/lab-reports/${uploaded.body.report.id}/file`);
    expect(crossedFile.status).toBe(404);
    await doctor.post(`/api/lab-reports/${reportId}/review`).send({}).expect(200);
    await desk.get(`/api/lab-reports/${reportId}/file`).expect(200);
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XXuYAAAAASUVORK5CYII=', 'base64');
    const secondReport = (await lab.post(`/api/lab-orders/${orderId}/report`).attach('file', image, {
      filename: 'fictional.png', contentType: 'image/png',
    }).expect(201)).body.report;
    await desk.get(`/api/lab-reports/${secondReport.id}/file`).expect(404);
    await doctor.post(`/api/lab-reports/${secondReport.id}/review`).send({}).expect(200);
    const reviewed = (await lab.get('/api/labs').query({ view: 'reviewed', patientId: patientA.body.patient.id }).expect(200)).body;
    expect(reviewed.orders[0].reports.map(({ id }: { id: string }) => id)).toEqual([secondReport.id, reportId]);
    const originalOrder = await prisma.labOrder.findUniqueOrThrow({ where: { id: orderId } });
    await prisma.labOrder.createMany({ data: Array.from({ length: 51 }, (_, index) => ({
      clinicId: originalOrder.clinicId, patientId: originalOrder.patientId, visitId,
      doctorId: originalOrder.doctorId, testName: `Fictional paged order ${index}`, createdAt: new Date('2026-01-01'),
    })) });
    const open = (await lab.get('/api/labs').query({ patientId: originalOrder.patientId }).expect(200)).body;
    const older = (await lab.get('/api/labs').query({ patientId: originalOrder.patientId, after: open.nextAfter }).expect(200)).body;
    expect(open.orders).toHaveLength(50);
    expect(older.orders).toHaveLength(1);
    expect(older.nextAfter).toBeNull();
    expect(open.orders.map(({ id }: { id: string }) => id)).not.toContain(older.orders[0].id);
    await lab.get('/api/labs').query({ after: open.nextAfter, patientId: patientB.body.patient.id }).expect(400);
  });

  it('rejects foreign browser mutations and malformed JSON before doing a write', async () => {
    const desk = await login('reception@test.clinic');
    await desk.post('/api/patients').set('Origin', 'https://unrelated.invalid').send({}).expect(403);
    await desk.post('/api/patients').set('Content-Type', 'application/json').send('{"invalid"').expect(400);
    await desk.get('/api/ready').expect(200);
    expect(await prisma.patient.count()).toBe(0);
  });

  it('accepts only one of two concurrent check-ins and two draft writes', async () => {
    const firstDesk = await login('reception@test.clinic');
    const secondDesk = await login('reception@test.clinic');
    const doctor = await login('doctor@test.clinic');
    const patient = await firstDesk.post('/api/patients').send({
      fullName: 'Fictional Concurrent Patient', sex: 'UNDISCLOSED', mobile: '9234567021', ageYears: 30,
    }).expect(201);
    const intake = { patientId: patient.body.patient.id, chiefComplaint: 'Fictional check-in race' };
    const queue = await Promise.all([firstDesk, secondDesk].map((desk) => desk.post('/api/queue').send(intake)));
    expect(queue.map((response) => response.status).sort()).toEqual([201, 409]);
    const entry = queue.find((response) => response.status === 201)!.body.entry;
    await doctor.post(`/api/queue/${entry.id}/start`).expect(200);
    const drafts = await Promise.all(['First fictional note', 'Second fictional note'].map((clinicalNotes) =>
      doctor.put(`/api/visits/${entry.visit.id}/consultation`).send({ clinicalNotes, expectedUpdatedAt: null }),
    ));
    expect(drafts.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await prisma.consultation.count({ where: { visitId: entry.visit.id } })).toBe(1);
  });

  it('pages older visits only inside the requested patient chart', async () => {
    const desk = await login('reception@test.clinic');
    const clinic = await prisma.clinic.findFirstOrThrow({ where: { name: 'Test Clinic' } });
    const patient = await prisma.patient.create({
      data: { clinicId: clinic.id, patientCode: 'HISTORY-1', fullName: 'Fictional History', sex: 'UNDISCLOSED', mobile: '9234567018' },
    });
    const other = await prisma.patient.create({
      data: { clinicId: clinic.id, patientCode: 'HISTORY-2', fullName: 'Fictional Other History', sex: 'UNDISCLOSED', mobile: '9234567019' },
    });
    await prisma.visit.createMany({ data: Array.from({ length: 52 }, (_, index) => ({
      id: `history-${String(index).padStart(2, '0')}`, clinicId: clinic.id, patientId: patient.id,
      visitType: 'WALK_IN', createdAt: new Date('2026-01-01'),
    })) });
    const recorder = await prisma.user.findUniqueOrThrow({ where: { email: 'doctor@test.clinic' } });
    const reading = await prisma.vital.create({
      data: { visitId: 'history-00', recordedById: recorder.id, pulse: 72 },
    });
    const fresh = (await desk.get(`/api/patients/${patient.id}`).expect(200)).body;
    expect(fresh.visits).toHaveLength(50);
    expect(fresh.latestVital).toBeNull();
    const older = (await desk.get(`/api/patients/${patient.id}`).query({ visitAfter: fresh.nextVisitAfter }).expect(200)).body;
    expect(older.visits.map(({ id }: { id: string }) => id)).toEqual(['history-01', 'history-00']);
    const leanPage = (await desk.get(`/api/patients/${patient.id}`).query({ view: 'visits', visitAfter: fresh.nextVisitAfter }).expect(200)).body;
    expect(leanPage.visits).toEqual(older.visits);
    expect(leanPage.labOrders).toEqual([]);
    await desk.get(`/api/patients/${other.id}`).query({ visitAfter: fresh.nextVisitAfter }).expect(400);
    expect((await desk.get('/api/patients').query({ q: '+91 92345 67018' }).expect(200)).body.patients[0].id).toBe(patient.id);
    const doctor = await login('doctor@test.clinic');
    expect((await doctor.get(`/api/patients/${patient.id}`).expect(200)).body.latestVital.id).toBe(reading.id);
    expect((await doctor.get(`/api/patients/${other.id}`).expect(200)).body.latestVital).toBeNull();
    const visitPath = '/api/visits/history-51';
    expect((await doctor.get(visitPath).expect(200)).body.history).toHaveLength(20);
    const lean = (await doctor.get(visitPath).query({ history: '0' }).expect(200)).body;
    expect(lean.visit.patient.id).toBe(patient.id);
    expect(lean.history).toEqual([]);
  });

  it('preserves a consultation draft and shares only reviewed reports present when a link was issued', async () => {
    const desk = await login('reception@test.clinic');
    const admin = await login('admin@test.clinic');
    const account = {
      name: 'Dr. Fictional Signer', email: 'signer@test.clinic', password, role: 'DOCTOR',
      specialty: 'General medicine', registrationNo: 'DEMO-1234', prescriptionPhone: '020 0000 0000',
    };
    await desk.post('/api/users').send(account).expect(403);
    const createdDoctor = (await admin.post('/api/users').send(account).expect(201)).body.user;
    const doctor = await login(account.email);
    const signature = [[[75, 85], [115, 45], [155, 95]]];
    await desk.put('/api/doctor-profile/signature').send({ signature }).expect(403);
    await doctor.put('/api/doctor-profile/signature').send({ signature, doctorId: 'someone-else' }).expect(400);
    await doctor.put('/api/doctor-profile/signature').send({ signature }).expect(204);
    expect((await doctor.get('/api/doctor-profile').expect(200)).body).toMatchObject({
      name: account.name, registrationNo: account.registrationNo, prescriptionPhone: account.prescriptionPhone, signature,
    });
    const otherDoctor = await login('doctor@test.clinic');
    expect((await otherDoctor.get('/api/doctor-profile').expect(200)).body.signature).toBeNull();
    const lab = await login('lab@test.clinic');
    const created = await desk.post('/api/patients').send({
      fullName: 'Fictional Demo Patient',
      sex: 'UNDISCLOSED',
      mobile: '9234567012',
      ageYears: 35,
    });
    const patientId = created.body.patient.id;
    const edit = await desk.patch(`/api/patients/${patientId}`).send({ dateOfBirth: null, ageYears: 36 });
    expect(edit.body.patient.ageYears).toBe(36);
    const queued = await desk.post('/api/queue').send({ patientId, chiefComplaint: 'Fictional intake' });
    const visitId = queued.body.entry.visit.id;
    expect((await doctor.post(`/api/visits/${visitId}/finalize`).send({ diagnosis: 'Demo only' })).status).toBe(409);
    expect((await doctor.post(`/api/queue/${queued.body.entry.id}/start`)).status).toBe(200);
    expect((await doctor.post(`/api/visits/${visitId}/vitals`).send({ heightCm: 160, weightKg: 60 })).status).toBe(201);
    const draft = await doctor.put(`/api/visits/${visitId}/consultation`).send({
      expectedUpdatedAt: null,
      symptoms: 'Demo symptom',
      symptomDuration: '2 days',
      examination: 'Fictional examination finding',
      labTests: ['Demo test'],
      items: [{ medicineName: 'Fictional teaching item', brandName: 'Fictional brand', formulation: 'Tablet', mealTiming: 'AFTER_FOOD' }],
    });
    expect(draft.body.consultation.draftLabTests).toEqual(['Demo test']);
    const paymentPath = `/api/prescriptions/${draft.body.prescriptions[0].id}/lab-payment`;
    await doctor.get(paymentPath).expect(404);
    const approved = await doctor.post(`/api/visits/${visitId}/finalize`).send({
      expectedUpdatedAt: draft.body.consultation.updatedAt,
      diagnosis: 'Demo only',
    });
    expect(approved.status).toBe(200);
    expect(approved.body.prescriptions[0].items[0].mealTiming).toBe('AFTER_FOOD');
    const approvedId = approved.body.prescriptions[0].id;
    expect(approved.body.prescriptions[0]).not.toHaveProperty('signedMark');
    expect(approved.body.prescriptions[0].printSnapshot).toMatchObject({
      doctorName: account.name,
      doctorPhone: account.prescriptionPhone,
      registrationNo: account.registrationNo,
      chiefComplaint: 'Fictional intake',
      symptoms: 'Demo symptom',
      examination: 'Fictional examination finding',
      vitals: ['Weight 60 kg', 'Height 160 cm'],
      tests: ['Demo test'],
      items: [{ medicineName: 'Fictional teaching item', brandName: 'Fictional brand' }],
      approvedDate: expect.any(String),
    });
    await admin.patch(`/api/users/${createdDoctor.id}`).send({ name: 'Updated fictional name', prescriptionPhone: null }).expect(200);
    await doctor.put('/api/doctor-profile/signature').send({ signature: null }).expect(204);
    const oldVersion = await prisma.prescription.findUniqueOrThrow({ where: { id: approvedId }, include: { signedMark: true } });
    expect(oldVersion.printSnapshot).toMatchObject({ doctorName: account.name, doctorPhone: account.prescriptionPhone });
    expect(oldVersion.signedMark?.strokes).toEqual(signature);
    await doctor.get(`/api/prescriptions/${approvedId}/pdf`).expect(200).expect('Content-Type', 'application/pdf');
    await desk.get(paymentPath).expect(403);
    await doctor.get(paymentPath).expect(200, { payment: null });
    const orderId = approved.body.labOrders[0].id;
    async function upload(name: string) {
      const file = Buffer.from(`%PDF-1.4\n% Fictional ${name}\n%%EOF`);
      const uploaded = await lab.post(`/api/lab-orders/${orderId}/report`)
        .attach('file', file, { filename: `${name}.pdf`, contentType: 'application/pdf' });
      expect(uploaded.status).toBe(201);
      return uploaded.body.report.id as string;
    }
    const first = await upload('first');
    const second = await upload('second');
    const review = await doctor.post(`/api/lab-reports/${first}/review`).send({});
    expect(review.status).toBe(200);
    const labs = await doctor.get('/api/labs');
    expect(labs.body.orders.find((order: { id: string }) => order.id === orderId).status).toBe('REPORT_AVAILABLE');
    const shared = await desk.post(`/api/patients/${patientId}/share-links`).send({});
    expect(shared.status).toBe(201);
    const portalPath = `/api${shared.body.path}`;
    expect((await request(app).get(portalPath)).body.reports.map((report: { id: string }) => report.id)).toEqual([first]);
    expect((await request(app).get(`${portalPath}/reports/${second}/file`)).status).toBe(404);
    expect((await doctor.post(`/api/lab-reports/${second}/review`).send({})).status).toBe(200);
    expect((await request(app).get(`${portalPath}/reports/${second}/file`)).status).toBe(404);
    await desk.delete(`/api/patients/${patientId}/share-links/${shared.body.id}`).expect(204);
    expect((await request(app).get(portalPath)).status).toBe(404);
  });

  it('ignores stale reminders after a follow-up moves and records the current occurrence once', async () => {
    const originalDate = addDays(clinicToday(), 2);
    const rescheduledDate = addDays(clinicToday(), 4);
    const desk = await login('reception@test.clinic');
    const doctor = await login('doctor@test.clinic');
    const created = await desk.post('/api/patients').send({
      fullName: 'Fictional Follow-Up Patient', sex: 'UNDISCLOSED', mobile: '9234567013', ageYears: 35,
    });
    const queued = await desk.post('/api/queue').send({ patientId: created.body.patient.id, chiefComplaint: 'Fictional follow-up intake' });
    const visitId = queued.body.entry.visit.id;
    await doctor.post(`/api/queue/${queued.body.entry.id}/start`).expect(200);
    await doctor.post(`/api/visits/${visitId}/finalize`).send({ followUpDate: originalDate }).expect(200);
    const task = await prisma.followUpTask.findFirstOrThrow({ where: { visitId } });
    await desk.patch(`/api/tasks/${task.id}`).send({ status: 'RESCHEDULED', followUpDate: rescheduledDate }).expect(200);
    await processFollowUpReminder(task.id, originalDate, 0);
    expect(await prisma.notification.count({ where: { followUpTaskId: task.id } })).toBe(0);
    await processFollowUpReminder(task.id, rescheduledDate, 1);
    await processFollowUpReminder(task.id, rescheduledDate, 1);
    const notifications = await prisma.notification.findMany({ where: { followUpTaskId: task.id } });
    expect(notifications).toHaveLength(1);
    expect(notifications[0].status).toBe('SKIPPED');
  });

  it('commits an approval and its reminder once, and can retry Redis dispatch independently', async () => {
    const doctor = await login('doctor@test.clinic');
    const patient = await doctor.post('/api/patients').send({
      fullName: 'Fictional Dispatch Patient', sex: 'UNDISCLOSED', mobile: '9234567014', ageYears: 30,
    });
    const queued = await doctor.post('/api/queue').send({
      patientId: patient.body.patient.id, chiefComplaint: 'Fictional dispatch intake',
    });
    const entry = queued.body.entry;
    await doctor.post(`/api/queue/${entry.id}/start`).expect(200);
    const dueDate = addDays(clinicToday(), 2);
    const approvalKey = 'ea1c1b30-9aaf-4a71-ad66-c4c73ba1df68';
    const finalize = (diagnosis: string) => doctor.post(`/api/visits/${entry.visit.id}/finalize`)
      .set('Idempotency-Key', approvalKey)
      .send({ expectedUpdatedAt: null, followUpDate: dueDate, diagnosis });
    const issued = await finalize('Fictional finding').expect(200);
    const replayed = await finalize('Fictional finding').expect(200);
    expect(replayed.body.approval).toEqual({ ...issued.body.approval, replayed: true });
    await finalize('Different finding').expect(409);
    expect(await prisma.prescription.count({ where: { visitId: entry.visit.id } })).toBe(1);
    const task = await prisma.followUpTask.findFirstOrThrow({ where: { visitId: entry.visit.id } });
    const key = { taskId_version: { taskId: task.id, version: 0 } };
    const stored = await prisma.reminderDispatch.findUniqueOrThrow({ where: key });
    expect(stored.nextAttemptAt.toISOString()).toBe(`${dueDate}T03:30:00.000Z`);

    await dispatchDueReminders(async () => { throw new Error('Redis unavailable in test'); }, stored.nextAttemptAt);
    const waiting = await prisma.reminderDispatch.findUniqueOrThrow({ where: key });
    expect(waiting.queuedAt).toBeNull();
    expect(waiting.attempts).toBe(1);
    const enqueued: unknown[][] = [];
    await dispatchDueReminders(async (...job) => enqueued.push(job), waiting.nextAttemptAt);
    expect(enqueued).toEqual([[task.id, dueDate, 0]]);
    expect((await prisma.reminderDispatch.findUniqueOrThrow({ where: key })).queuedAt).not.toBeNull();
  });

  it('cancels a follow-up without editing the issued prescription and does not re-open it on correction', async () => {
    const desk = await login('reception@test.clinic');
    const doctor = await login('doctor@test.clinic');
    const patient = await desk.post('/api/patients').send({
      fullName: 'Fictional Cancellation Patient', sex: 'UNDISCLOSED', mobile: '9234567015', ageYears: 30,
    });
    const queued = await desk.post('/api/queue').send({
      patientId: patient.body.patient.id, chiefComplaint: 'Fictional cancellation intake',
    });
    const entry = queued.body.entry;
    const dueDate = addDays(clinicToday(), 2);
    const movedDate = addDays(clinicToday(), 4);
    await doctor.post(`/api/queue/${entry.id}/start`).expect(200);
    const issued = await doctor.post(`/api/visits/${entry.visit.id}/finalize`).send({ followUpDate: dueDate }).expect(200);
    const task = await prisma.followUpTask.findFirstOrThrow({ where: { visitId: entry.visit.id } });
    const before = (await desk.get('/api/tasks').query({ followUpView: 'upcoming' }).expect(200)).body.followUps[0];
    expect(before).toMatchObject({ id: task.id, reminderStatus: 'SCHEDULED', patient: { consentSms: false, consentWhatsapp: false } });
    await desk.patch(`/api/tasks/${task.id}`).send({ status: 'RESCHEDULED', followUpDate: movedDate }).expect(200);
    await desk.patch(`/api/tasks/${task.id}`).send({ status: 'COMPLETED', expectedUpdatedAt: before.updatedAt }).expect(409);
    await doctor.post(`/api/visits/${entry.visit.id}/finalize`).send({
      reason: 'Fictional stale correction', expectedFollowUpRevision: issued.body.followUp.revision, followUpDate: dueDate,
    }).expect(409);
    await desk.patch(`/api/tasks/${task.id}`).send({ status: 'CANCELLED', reason: 'Fictional cancellation' }).expect(200);
    expect((await desk.get('/api/tasks').query({ followUpView: 'closed' }).expect(200)).body.followUps[0]).toMatchObject({ id: task.id, status: 'CANCELLED', reminderStatus: null });
    await desk.patch(`/api/tasks/${task.id}`).send({ status: 'RESCHEDULED', followUpDate: movedDate }).expect(409);
    const chart = await doctor.get(`/api/visits/${entry.visit.id}`).expect(200);
    expect(chart.body.visit.followUp.dueDate).toBeNull();
    expect(chart.body.visit.prescriptions[0].followUpDate.slice(0, 10)).toBe(dueDate);
    await doctor.post(`/api/visits/${entry.visit.id}/finalize`).send({
      reason: 'Fictional later correction', expectedFollowUpRevision: chart.body.visit.followUp.revision,
    }).expect(200);
    expect((await prisma.followUpTask.findMany({ where: { visitId: entry.visit.id } })).map((row) => row.status)).toEqual(['CANCELLED']);
  });

  it('paginates the two task lists independently and returns only review summaries', async () => {
    const desk = await login('reception@test.clinic');
    const uploader = await prisma.user.findUniqueOrThrow({ where: { email: 'lab@test.clinic' } });
    const patient = await desk.post('/api/patients').send({
      fullName: 'Fictional Task Page Patient', sex: 'UNDISCLOSED', mobile: '9234567016', ageYears: 30,
    });
    const records = Array.from({ length: 26 }, (_, index) => String(index).padStart(2, '0'));
    const common = { clinicId: uploader.clinicId, patientId: patient.body.patient.id };
    await prisma.followUpTask.createMany({ data: records.map((index) => ({
      ...common, id: `task-page-${index}`, dueDate: new Date('2027-01-01'),
    })) });
    await prisma.labReport.createMany({ data: records.map((index) => ({
      ...common, id: `report-page-${index}`, fileName: `${index}.pdf`, mimeType: 'application/pdf',
      storageKey: `${index}.pdf`, uploadedById: uploader.id, reportedAt: new Date('2027-01-01'), notes: 'Not a worklist field',
    })) });
    const first = (await desk.get('/api/tasks').expect(200)).body;
    expect(first.followUps).toHaveLength(25);
    expect(first.reportReviews).toHaveLength(25);
    expect(first.reportReviews[0]).not.toHaveProperty('storageKey');
    expect(first.reportReviews[0]).not.toHaveProperty('notes');
    const next = (await desk.get('/api/tasks').query({ followUpAfter: first.nextFollowUpAfter }).expect(200)).body;
    expect(next.followUps.map((row: { id: string }) => row.id)).toEqual(['task-page-25']);
    expect(next.reportReviews).toEqual(first.reportReviews);
    expect(next.nextFollowUpAfter).toBeNull();
    const reportNext = (await desk.get('/api/tasks').query({ reportAfter: first.nextReportAfter }).expect(200)).body;
    expect(reportNext.reportReviews.map((row: { id: string }) => row.id)).toEqual(['report-page-00']);
    expect(reportNext.followUps).toEqual(first.followUps);
  });
});
