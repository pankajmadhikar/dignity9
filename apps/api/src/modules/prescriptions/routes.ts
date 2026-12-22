import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { audit, clientIp, HttpError, prisma } from '../../lib';
import { authed, requireAuth, requireRole, wrap } from '../../middleware/auth';
import { prescriptionPrintData, streamPrescription, type PrescriptionPdf } from './pdf';

const router = Router();
router.use(requireAuth);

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
      doctor: true,
      visit: { include: { patient: true, labOrders: true, clinic: true, consultation: true } },
    },
  });
}

export function writePrescriptionPdf(res: Parameters<typeof streamPrescription>[0], prescription: PrintablePrescription) {
  const data = prescription.printSnapshot as PrescriptionPdf | null;
  streamPrescription(res, data ?? prescriptionPrintData({
    ...prescription,
    followUpInstructions: prescription.followUpInstructions ?? prescription.visit.consultation?.followUpInstructions ?? null,
  }, prescription.visit, prescription.doctor, prescription.items));
}

export default router;
