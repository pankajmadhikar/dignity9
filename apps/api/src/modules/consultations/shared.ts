import { ageFromDob } from '../../utils/domain';
import { HttpError, prisma } from '../../lib';

const sexLabel: Record<string, string> = {
  FEMALE: 'Female',
  MALE: 'Male',
  OTHER: 'Other',
  UNDISCLOSED: 'Undisclosed',
};

export function ageSex(patient: { dateOfBirth: Date | null; ageYears: number | null; sex: string }, at?: Date) {
  const age = patient.dateOfBirth ? ageFromDob(patient.dateOfBirth, at) : patient.ageYears;
  return [age != null ? `${age} yrs` : 'Age not recorded', sexLabel[patient.sex] ?? patient.sex].join(' · ');
}

export function snapshot(consultation: {
  symptoms: string | null;
  symptomDuration: string | null;
  examination: string | null;
  diagnosis: string | null;
  clinicalNotes: string | null;
  treatmentPlan: string | null;
  followUpDate: Date | null;
  followUpInstructions: string | null;
  status: string;
}) {
  return {
    symptoms: consultation.symptoms,
    symptomDuration: consultation.symptomDuration,
    examination: consultation.examination,
    diagnosis: consultation.diagnosis,
    clinicalNotes: consultation.clinicalNotes,
    treatmentPlan: consultation.treatmentPlan,
    followUpDate: consultation.followUpDate ? consultation.followUpDate.toISOString().slice(0, 10) : null,
    followUpInstructions: consultation.followUpInstructions,
    status: consultation.status,
  };
}

export async function ownVisit(clinicId: string, visitId: string, db: Pick<typeof prisma, 'visit'> = prisma) {
  const visit = await db.visit.findFirst({
    where: { id: visitId, clinicId },
    include: {
      patient: true,
      clinic: true,
      doctor: { select: { id: true, name: true, specialty: true, registrationNo: true } },
      queue: true,
      consultation: true,
      vitals: { orderBy: { recordedAt: 'desc' }, include: { recordedBy: { select: { id: true, name: true } } } },
      prescriptions: {
        orderBy: { version: 'desc' },
        omit: { approvalKey: true, approvalDigest: true },
        include: { items: { orderBy: { sortOrder: 'asc' } }, doctor: { select: { id: true, name: true } } },
      },
      followUps: {
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: { id: true, updatedAt: true, status: true, dueDate: true, instructions: true, reminderVersion: true },
      },
      labOrders: { include: { reports: true }, orderBy: { createdAt: 'asc' } },
      documents: { orderBy: { createdAt: 'desc' }, include: { uploadedBy: { select: { id: true, name: true } } } },
      alerts: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!visit) throw new HttpError(404, 'Visit not found');
  return visit;
}

export function assertDoctorOwns(userId: string, doctorId: string | null) {
  if (doctorId && doctorId !== userId) throw new HttpError(403, 'Another doctor is assigned to this visit');
}

export function visitFollowUp(visit: Awaited<ReturnType<typeof ownVisit>>) {
  const latest = visit.followUps[0];
  if (!latest || visit.consultation?.status !== 'FINALIZED') {
    return {
      dueDate: visit.consultation?.followUpDate ?? null,
      instructions: visit.consultation?.followUpInstructions ?? null,
      revision: null,
    };
  }
  const open = latest.status === 'PENDING' || latest.status === 'RESCHEDULED';
  return {
    dueDate: open ? latest.dueDate : null,
    instructions: open ? latest.instructions : null,
    revision: `${latest.id}:${latest.updatedAt.toISOString()}`,
  };
}
