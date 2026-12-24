import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { audit, hashPassword, prisma } from '../lib';

class AlreadyProvisioned extends Error {}

async function main() {
  const input = z.object({
    clinicName: z.string().trim().min(2).max(120),
    adminName: z.string().trim().min(2).max(120),
    adminEmail: z.string().trim().email().max(254),
    password: z.string().min(12).refine((value) => Buffer.byteLength(value) <= 72 && !/[\r\n\0]/.test(value)),
  }).safeParse({
    clinicName: process.env.INITIAL_CLINIC_NAME,
    adminName: process.env.INITIAL_ADMIN_NAME,
    adminEmail: process.env.INITIAL_ADMIN_EMAIL,
    password: readFileSync(0, 'utf8').replace(/\r?\n$/, ''),
  });
  if (!input.success) {
    process.stderr.write('Provide INITIAL_CLINIC_NAME, INITIAL_ADMIN_NAME, INITIAL_ADMIN_EMAIL and a password of at least 12 characters and at most 72 UTF-8 bytes on stdin.\n');
    process.exitCode = 1;
    return;
  }
  const { clinicName, adminName, adminEmail, password } = input.data;
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    if (await tx.clinic.count()) throw new AlreadyProvisioned();
    const clinic = await tx.clinic.create({ data: { name: clinicName, timezone: 'Asia/Kolkata' } });
    const admin = await tx.user.create({
      data: { clinicId: clinic.id, name: adminName, email: adminEmail.toLowerCase(), passwordHash, role: 'ADMIN' },
      select: { id: true },
    });
    await audit(tx, { clinicId: clinic.id, userId: admin.id, action: 'clinic.provision', entityType: 'Clinic', entityId: clinic.id });
  }, { isolationLevel: 'Serializable' });
  process.stdout.write('Initial clinic and administrator created.\n');
}

void main().catch((error: unknown) => {
  process.stderr.write(error instanceof AlreadyProvisioned ? 'This database already contains a clinic.\n' : 'Provisioning failed. Check the target and migration state.\n');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
