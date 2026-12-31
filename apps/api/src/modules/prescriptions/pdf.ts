import type { Response } from 'express';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import type { Clinic, Patient, Prescription, User, Vital } from '@prisma/client';
import { signatureStrokes } from '../../utils/signature';
import { formatMobile } from '../../utils/domain';
import { ageSex } from '../consultations/shared';

type Item = {
  medicineName: string;
  brandName?: string | null;
  formulation?: string | null;
  strength?: string | null;
  dosage?: string | null;
  route?: string | null;
  frequency?: string | null;
  duration?: string | null;
  quantity?: string | null;
  instructions?: string | null;
  mealTiming?: string | null;
};

export type PrescriptionPdf = {
  clinicName: string;
  clinicAddress?: string | null;
  clinicPhone?: string | null;
  clinicEmail?: string | null;
  doctorName: string;
  specialty?: string | null;
  registrationNo?: string | null;
  doctorPhone?: string | null;
  patientName: string;
  patientCode: string;
  ageSex: string;
  mobile: string;
  visitDate: string;
  approvedDate?: string | null;
  chiefComplaint?: string | null;
  symptoms?: string | null;
  examination?: string | null;
  vitals?: string[];
  diagnosis?: string | null;
  notes?: string | null;
  followUpDate?: string | null;
  followUpInstructions?: string | null;
  tests: string[];
  items: Item[];
};

const logo = readFileSync(join(__dirname, '../../assets/dignity9-hospital.png'));
const palette = { brown: '#57382d', red: '#9f2328', navy: '#202a43', muted: '#556070', cream: '#f8f1e6' };

export function mealTimingLabel(value?: string | null) {
  switch (value) {
    case 'BEFORE_FOOD': return 'Before food';
    case 'AFTER_FOOD': return 'After food';
    case 'WITH_FOOD': return 'With food';
    default: return null;
  }
}

export function prescriptionPrintData(
  prescription: Pick<Prescription, 'version' | 'diagnosis' | 'notes' | 'followUpDate' | 'followUpInstructions' | 'approvedAt'>,
  visit: {
    clinic: Clinic;
    patient: Patient;
    createdAt: Date;
    chiefComplaint?: string | null;
    symptoms?: string | null;
    examination?: string | null;
    vital?: Pick<Vital, 'systolic' | 'diastolic' | 'pulse' | 'spo2' | 'temperatureC' | 'weightKg' | 'heightCm'>;
    labOrders: { testName: string }[];
  },
  doctor: Pick<User, 'name' | 'registrationNo' | 'specialty' | 'prescriptionPhone'>,
  items: Item[],
): PrescriptionPdf {
  const { clinic, patient } = visit;
  const dateFormat = new Intl.DateTimeFormat('en-IN', {
    timeZone: clinic.timezone, day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
    timeZoneName: 'short',
  });
  const vital = visit.vital;
  return {
    clinicName: clinic.name,
    clinicAddress: clinic.address,
    clinicPhone: clinic.phone,
    clinicEmail: clinic.email,
    doctorName: doctor.name,
    specialty: doctor.specialty,
    registrationNo: doctor.registrationNo,
    doctorPhone: doctor.prescriptionPhone,
    patientName: patient.fullName,
    patientCode: patient.patientCode,
    ageSex: ageSex(patient, visit.createdAt),
    mobile: formatMobile(patient.mobile),
    visitDate: `${dateFormat.format(visit.createdAt)} · v${prescription.version}`,
    approvedDate: prescription.approvedAt ? dateFormat.format(prescription.approvedAt) : null,
    chiefComplaint: visit.chiefComplaint ?? null,
    symptoms: visit.symptoms ?? null,
    examination: visit.examination ?? null,
    vitals: vital ? [
      vital.systolic != null && vital.diastolic != null ? `BP ${vital.systolic}/${vital.diastolic} mmHg` : null,
      vital.pulse != null ? `Pulse ${vital.pulse} bpm` : null,
      vital.spo2 != null ? `SpO2 ${vital.spo2}%` : null,
      vital.temperatureC != null ? `Temp ${Math.round((vital.temperatureC * 9 / 5 + 32) * 10) / 10} °F` : null,
      vital.weightKg != null ? `Weight ${vital.weightKg} kg` : null,
      vital.heightCm != null ? `Height ${vital.heightCm} cm` : null,
    ].filter((value): value is string => value !== null) : [],
    diagnosis: prescription.diagnosis,
    notes: prescription.notes,
    followUpDate: prescription.followUpDate?.toISOString().slice(0, 10) ?? null,
    followUpInstructions: prescription.followUpInstructions,
    tests: visit.labOrders.map((order) => order.testName),
    items: items.map(({ medicineName, brandName, formulation, strength, dosage, route, frequency, duration, quantity, instructions, mealTiming }) => ({
      medicineName, brandName: brandName ?? null, formulation, strength, dosage, route, frequency, duration, quantity, instructions, mealTiming,
    })),
  };
}

export function streamPrescription(res: Response, data: PrescriptionPdf, signedMark?: unknown) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 64, right: 48, bottom: 60, left: 48 } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="prescription-${data.patientCode}.pdf"`);
  doc.pipe(res);

  function stationery(continued: boolean) {
    doc.save();
    doc.rect(0, 0, 13, doc.page.height).fill(palette.brown);
    doc.rect(13, doc.page.height - 38, doc.page.width - 13, 38).fill(palette.brown);
    doc.opacity(0.065).image(logo, 135, 350, { width: 325 });
    doc.restore();
    doc.font('Helvetica').fontSize(9).fillColor('#ffffff')
      .text('dignity9hospital.com', 48, doc.page.height - 24, { lineBreak: false });
    if (continued) {
      doc.font('Helvetica-Bold').fontSize(10).fillColor(palette.navy)
        .text(`Prescription continued · ${data.patientCode}`, 48, 32, { lineBreak: false });
    }
    doc.x = 48;
    doc.y = doc.page.margins.top;
  }
  stationery(false);
  doc.on('pageAdded', () => stationery(true));

  const doctorDetails = [data.specialty, data.registrationNo ? `Reg. ${data.registrationNo}` : null, data.doctorPhone]
    .filter((line): line is string => Boolean(line));
  const nameHeight = doc.font('Helvetica-Bold').fontSize(11).heightOfString(data.doctorName, { width: 180 });
  doc.font('Helvetica').fontSize(9);
  const detailsHeight = doctorDetails.reduce((height, line) => height + doc.heightOfString(line, { width: 180 }), 0);
  const headerHeight = Math.max(98, 37 + nameHeight + detailsHeight);
  doc.rect(13, 0, doc.page.width - 13, headerHeight).fill(palette.cream);
  doc.rect(348, 0, doc.page.width - 348, headerHeight).fill(palette.brown);
  doc.image(logo, 48, 15, { width: 220 });
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#ffffff')
    .text(data.doctorName, 367, 23, { width: 180, align: 'right' });
  doc.font('Helvetica').fontSize(9);
  for (const line of doctorDetails) doc.text(line, { width: 180, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(10).fillColor(palette.navy).text(data.clinicName, 48, headerHeight + 11, { width: 499 });
  const contacts = [data.clinicAddress, data.clinicPhone, data.clinicEmail].filter(Boolean).join(' · ');
  if (contacts) doc.font('Helvetica').fontSize(9).fillColor(palette.muted).text(contacts, { width: 499 });
  let y = Math.max(132, doc.y + 10);
  doc.fillColor('#1a2332').font('Helvetica-Bold').fontSize(13).text(data.patientName, 48, y, { width: 300 });
  const patientLineY = doc.y + 4;
  doc.font('Helvetica').fontSize(10).fillColor('#526072').text(`${data.patientCode}    ${data.ageSex}    ${data.mobile}`, 48, patientLineY, { width: 300 });
  const patientEnd = doc.y;
  doc.text(data.visitDate, 360, y + 4, { width: 187, align: 'right' });
  y = Math.max(patientEnd, doc.y) + 12;
  doc.moveTo(48, y).lineTo(547, y).strokeColor('#e4dccf').stroke();
  y += 16;

  function ensureSpace(height: number) {
    if (y + height <= doc.page.height - doc.page.margins.bottom) return;
    doc.addPage();
    y = doc.y;
  }

  function clinicalSection(label: string, text?: string | null) {
    if (!text) return;
    ensureSpace(38);
    doc.fillColor(palette.red).fontSize(8).font('Helvetica-Bold').text(label, 48, y);
    doc.fillColor(palette.navy).font('Helvetica').fontSize(11).text(text, 48, y + 12, { width: 499 });
    y = doc.y + 14;
  }

  clinicalSection('CHIEF COMPLAINT', data.chiefComplaint);
  clinicalSection('SYMPTOMS', data.symptoms);
  clinicalSection('EXAMINATION FINDINGS', data.examination);
  clinicalSection('RECORDED VITALS', data.vitals?.join(' · '));
  clinicalSection('DIAGNOSIS', data.diagnosis);

  ensureSpace(54);
  doc.fillColor(palette.red).font('Helvetica-Bold').fontSize(18).text('Rx', 48, y);
  y += 26;

  if (!data.items.length) {
    doc.fillColor('#1a2332').font('Helvetica').fontSize(11).text('No medicines prescribed.', 48, y);
    y += 22;
  }

  data.items.forEach((item, index) => {
    const name = item.brandName ? `${item.brandName} (${item.medicineName})` : item.medicineName;
    const title = [name, item.strength, item.formulation].filter(Boolean).join(' · ');
    const numberedTitle = `${index + 1}.  ${title}`;
    const detail = [
      item.dosage,
      item.frequency,
      item.duration,
      mealTimingLabel(item.mealTiming),
      item.route ? `Route: ${item.route}` : null,
      item.quantity ? `Qty: ${item.quantity}` : null,
    ]
      .filter(Boolean)
      .join('    ·    ') || 'As directed';
    const titleHeight = doc.font('Helvetica-Bold').fontSize(11).heightOfString(numberedTitle, { width: 499 });
    const detailHeight = doc.font('Helvetica').fontSize(10).heightOfString(detail, { width: 470 });
    const instructionHeight = item.instructions ? doc.fontSize(9).heightOfString(item.instructions, { width: 470 }) : 0;
    ensureSpace(titleHeight + detailHeight + instructionHeight + 18);
    doc.fillColor('#1a2332').font('Helvetica-Bold').fontSize(11).text(numberedTitle, 48, y, { width: 499 });
    y = doc.y + 3;
    doc.font('Helvetica').fontSize(10).fillColor('#243140').text(detail, 66, y, { width: 470 });
    y = doc.y + 2;
    if (item.instructions) {
      doc.fontSize(9).fillColor('#526072').text(item.instructions, 66, y, { width: 470 });
      y = doc.y + 2;
    }
    y += 10;
  });

  if (data.notes) {
    ensureSpace(doc.font('Helvetica').fontSize(10).heightOfString(data.notes, { width: 499 }) + 26);
    doc.fillColor('#7a8694').font('Helvetica-Bold').fontSize(8).text('INSTRUCTIONS', 48, y);
    doc.fillColor('#1a2332').font('Helvetica').fontSize(10).text(data.notes, 48, y + 12, { width: 499 });
    y = doc.y + 14;
  }

  if (data.followUpDate) {
    ensureSpace((data.followUpInstructions ? doc.font('Helvetica').fontSize(10).heightOfString(data.followUpInstructions, { width: 499 }) : 0) + 26);
    doc.fillColor('#1a2332').font('Helvetica-Bold').fontSize(10).text(`Follow-up: ${data.followUpDate}`, 48, y);
    y = doc.y + 4;
    if (data.followUpInstructions) {
      doc.font('Helvetica').fontSize(10).text(data.followUpInstructions, 48, y, { width: 499 });
      y = doc.y + 8;
    }
  }

  if (data.tests.length) {
    const tests = `Tests advised: ${data.tests.join(', ')}`;
    ensureSpace(doc.font('Helvetica-Bold').fontSize(10).heightOfString(tests, { width: 499 }) + 12);
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#1a2332').text(tests, 48, y, { width: 499 });
    y = doc.y + 12;
  }

  const mark = signatureStrokes.safeParse(signedMark);
  ensureSpace(mark.success ? 145 : 100);
  y += 16;
  if (mark.success) {
    doc.save().lineWidth(1.35).lineCap('round').lineJoin('round');
    for (const [start, ...points] of mark.data) {
      doc.moveTo(392 + start[0] / 4, y + start[1] / 4);
      for (const [x, offsetY] of points) doc.lineTo(392 + x / 4, y + offsetY / 4);
      doc.stroke(palette.navy);
    }
    doc.restore();
    y += 48;
  }
  doc.moveTo(270, y).lineTo(547, y).strokeColor(palette.brown).stroke();
  doc.font('Helvetica-Bold').fontSize(11).fillColor(palette.navy).text(data.doctorName, 270, y + 8, { width: 277, align: 'right' });
  doc.font('Helvetica').fontSize(9).fillColor(palette.muted);
  if (data.registrationNo) doc.text(`Registration: ${data.registrationNo}`, { width: 277, align: 'right' });
  doc.text(data.approvedDate
    ? `${mark.success ? 'Signed on approval' : 'Approved electronically'} · ${data.approvedDate}`
    : 'Approved in Dignity 9', { width: 277, align: 'right' });
  doc.fontSize(8).text('For the named patient and treating clinic. Measurement alerts support review and are not a diagnosis.',
    48, doc.y + 14, { width: 499 });
  doc.end();
}
