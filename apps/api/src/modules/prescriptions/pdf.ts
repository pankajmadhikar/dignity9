import type { Response } from 'express';
import PDFDocument from 'pdfkit';
import type { Clinic, Patient, Prescription, User } from '@prisma/client';
import { formatMobile } from '../../utils/domain';
import { ageSex } from '../consultations/shared';

type Item = {
  medicineName: string;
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
  patientName: string;
  patientCode: string;
  ageSex: string;
  mobile: string;
  visitDate: string;
  diagnosis?: string | null;
  notes?: string | null;
  followUpDate?: string | null;
  followUpInstructions?: string | null;
  tests: string[];
  items: Item[];
};

export function mealTimingLabel(value?: string | null) {
  switch (value) {
    case 'BEFORE_FOOD': return 'Before food';
    case 'AFTER_FOOD': return 'After food';
    case 'WITH_FOOD': return 'With food';
    default: return null;
  }
}

export function prescriptionPrintData(
  prescription: Pick<Prescription, 'version' | 'diagnosis' | 'notes' | 'followUpDate' | 'followUpInstructions'>,
  visit: {
    clinic: Clinic;
    patient: Patient;
    createdAt: Date;
    labOrders: { testName: string }[];
  },
  doctor: Pick<User, 'name' | 'registrationNo' | 'specialty'>,
  items: Item[],
): PrescriptionPdf {
  const { clinic, patient } = visit;
  const when = new Intl.DateTimeFormat('en-IN', {
    timeZone: clinic.timezone, day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(visit.createdAt);
  return {
    clinicName: clinic.name,
    clinicAddress: clinic.address,
    clinicPhone: clinic.phone,
    clinicEmail: clinic.email,
    doctorName: doctor.name,
    specialty: doctor.specialty,
    registrationNo: doctor.registrationNo,
    patientName: patient.fullName,
    patientCode: patient.patientCode,
    ageSex: ageSex(patient, visit.createdAt),
    mobile: formatMobile(patient.mobile),
    visitDate: `${when} · v${prescription.version}`,
    diagnosis: prescription.diagnosis,
    notes: prescription.notes,
    followUpDate: prescription.followUpDate?.toISOString().slice(0, 10) ?? null,
    followUpInstructions: prescription.followUpInstructions,
    tests: visit.labOrders.map((order) => order.testName),
    items: items.map(({ medicineName, formulation, strength, dosage, route, frequency, duration, quantity, instructions, mealTiming }) => ({
      medicineName, formulation, strength, dosage, route, frequency, duration, quantity, instructions, mealTiming,
    })),
  };
}

export function streamPrescription(res: Response, data: PrescriptionPdf) {
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="prescription-${data.patientCode}.pdf"`);
  doc.pipe(res);

  doc.save();
  doc.rect(0, 0, doc.page.width, 96).fill('#0c6b66');
  doc.restore();
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text(data.clinicName, 48, 26, { width: 340 });
  doc.font('Helvetica').fontSize(9);
  doc.text(data.clinicAddress || 'Outpatient department', 48, 54, { width: 340 });
  doc.text([data.clinicPhone, data.clinicEmail].filter(Boolean).join('   ·   '), 48, 70, { width: 340 });
  doc.font('Helvetica-Bold').fontSize(12).text(data.doctorName, 390, 28, { width: 160, align: 'right' });
  doc.font('Helvetica').fontSize(9).fillColor('#e7f4f2');
  if (data.specialty) doc.text(data.specialty, 390, 48, { width: 160, align: 'right' });
  if (data.registrationNo) doc.text(`Reg. ${data.registrationNo}`, 390, 64, { width: 160, align: 'right' });

  let y = 118;
  doc.fillColor('#1a2332').font('Helvetica-Bold').fontSize(13).text(data.patientName, 48, y, { width: 300 });
  const patientLineY = doc.y + 4;
  doc.font('Helvetica').fontSize(10).fillColor('#526072').text(`${data.patientCode}    ${data.ageSex}    ${data.mobile}`, 48, patientLineY, { width: 300 });
  const patientEnd = doc.y;
  doc.text(data.visitDate, 360, y + 4, { width: 187, align: 'right' });
  y = Math.max(patientEnd, doc.y) + 12;
  doc.moveTo(48, y).lineTo(547, y).strokeColor('#e4dccf').stroke();
  y += 16;

  function ensureSpace(height: number) {
    if (y + height <= 750) return;
    doc.addPage();
    doc.fillColor('#0c6b66').font('Helvetica-Bold').fontSize(12).text('Prescription continued', 48, 48);
    doc.fillColor('#526072').font('Helvetica').fontSize(9)
      .text(`${data.patientName} · ${data.patientCode} · ${data.visitDate}`, 48, doc.y + 4, { width: 499 });
    y = doc.y + 18;
  }

  if (data.diagnosis) {
    doc.fillColor('#7a8694').fontSize(8).font('Helvetica-Bold').text('DIAGNOSIS', 48, y);
    doc.fillColor('#1a2332').font('Helvetica').fontSize(11).text(data.diagnosis, 48, y + 12, { width: 499 });
    y = doc.y + 14;
  }

  doc.fillColor('#0c6b66').font('Helvetica-Bold').fontSize(18).text('Rx', 48, y);
  y += 26;

  if (!data.items.length) {
    doc.fillColor('#1a2332').font('Helvetica').fontSize(11).text('No medicines prescribed.', 48, y);
    y += 22;
  }

  data.items.forEach((item, index) => {
    const title = [item.medicineName, item.strength, item.formulation].filter(Boolean).join(' · ');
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

  ensureSpace(80);
  y = Math.max(y + 20, 670);
  doc.moveTo(370, y).lineTo(540, y).strokeColor('#1a2332').stroke();
  doc.font('Helvetica').fontSize(9).fillColor('#526072').text(data.doctorName, 360, y + 6, { width: 180, align: 'right' });
  doc.text('Approved in Dignity Clinic', 360, y + 20, { width: 180, align: 'right' });
  doc.fontSize(8).fillColor('#8b95a1').text(
    'This document is for the named patient and treating clinic. Configured measurement alerts support review and are not a diagnosis.',
    48,
    770,
    { width: 500, align: 'left' },
  );
  doc.end();
}
