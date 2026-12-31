import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { audit, clientIp, HttpError, prisma } from '../../lib';
import { authed, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { env } from '../../config/env';
import { prescriptionPrintData, streamPrescription, type PrescriptionPdf } from './pdf';

const router = Router();
router.use(requireAuth);

router.get(
  '/prescriptions/:id/lab-payment',
  requireRole('DOCTOR'),
  wrap(async (req, res) => {
    const user = authed(req);
    const eligible = await prisma.prescription.findFirst({
      where: {
        id: req.params.id,
        doctorId: user.id,
        status: 'APPROVED',
        visit: {
          clinicId: user.clinicId,
          doctorId: user.id,
          consultation: { status: 'FINALIZED' },
          labOrders: { some: { status: { not: 'CANCELLED' } } },
        },
      },
      select: {
        id: true,
        visit: { select: { prescriptions: { where: { status: 'APPROVED' }, orderBy: { version: 'desc' }, take: 1, select: { id: true } } } },
      },
    });
    if (!eligible || eligible.visit.prescriptions[0]?.id !== eligible.id) throw new HttpError(404, 'Lab payment is not available for this prescription');
    const { LAB_PAYMENT_PAYEE: payee, LAB_PAYMENT_QR_PNG_BASE64: image } = env;
    res.json({ payment: payee && image ? { payee, qr: `data:image/png;base64,${image}` } : null });
  }),
);

router.get(
  '/prescriptions/:id/pdf',
  requireRole('DOCTOR', 'ADMIN', 'RECEPTIONIST'),
  wrap(async (req, res) => {
    const user = authed(req);
    const prescription = await getPrescription({ id: req.params.id, visit: { clinicId: user.clinicId } });
    if (!prescription) throw new HttpError(404, 'Prescription not found');
    if (prescription.status !== 'APPROVED') throw new HttpError(400, 'Approve the prescription before printing');
    await audit(prisma, {
      clinicId: user.clinicId,
      userId: user.id,
      action: 'prescription.print',
      entityType: 'Prescription',
      entityId: prescription.id,
      ip: clientIp(req),
    });
    writePrescriptionPdf(res, prescription);
  }),
);

type PrintablePrescription = NonNullable<Awaited<ReturnType<typeof getPrescription>>>;

export function getPrescription(where: Prisma.PrescriptionWhereInput) {
  return prisma.prescription.findFirst({
    where,
    include: {
      items: { orderBy: { sortOrder: 'asc' } },
      signedMark: { select: { strokes: true } },
      doctor: true,
      visit: { include: { patient: true, labOrders: true, clinic: true, consultation: true } },
    },
  });
}

export function writePrescriptionPdf(res: Parameters<typeof streamPrescription>[0], prescription: PrintablePrescription) {
  const data = prescription.printSnapshot as PrescriptionPdf | null;
  const { clinic, patient, createdAt, labOrders } = prescription.visit;
  streamPrescription(res, data ?? prescriptionPrintData({
    ...prescription,
    followUpInstructions: prescription.followUpInstructions ?? prescription.visit.consultation?.followUpInstructions ?? null,
  }, { clinic, patient, createdAt, labOrders }, { ...prescription.doctor, prescriptionPhone: null }, prescription.items), prescription.signedMark?.strokes);
}

export default router;
