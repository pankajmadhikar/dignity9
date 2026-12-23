import crypto from 'crypto';
import multer from 'multer';
import { Prisma } from '@prisma/client';
import { deleteStoredFile, writeStoredFile } from '../../integrations/storage';
import { HttpError } from '../../utils/errors';
import { logger } from '../../utils/logger';

const fileTypes = new Map([
  ['application/pdf', { extension: '.pdf', matches: (body: Buffer) => body.subarray(0, 5).toString('ascii') === '%PDF-' }],
  ['image/png', { extension: '.png', matches: (body: Buffer) => body.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) }],
  ['image/jpeg', { extension: '.jpg', matches: (body: Buffer) => body.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) }],
  ['image/webp', { extension: '.webp', matches: (body: Buffer) => body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP' }],
]);

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, fields: 8, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!fileTypes.has(file.mimetype)) {
      cb(new Error('Upload a PDF or image file'));
      return;
    }
    cb(null, true);
  },
});

export async function storeUpload<T>(file: Express.Multer.File, saveRecord: (storageKey: string) => Promise<T>) {
  const type = fileTypes.get(file.mimetype);
  if (!type?.matches(file.buffer)) throw new HttpError(400, 'File content does not match its type');
  const storageKey = `${crypto.randomBytes(16).toString('hex')}${type.extension}`;
  await writeStoredFile(storageKey, file.buffer, file.mimetype);
  try {
    return await saveRecord(storageKey);
  } catch (error) {
    const rejected = error instanceof HttpError || (error instanceof Prisma.PrismaClientKnownRequestError
      && ['P2002', 'P2003', 'P2025', 'P2034'].includes(error.code));
    if (rejected) {
      await deleteStoredFile(storageKey).catch(() => logger.error({ storageKey }, 'Could not remove an unlinked upload'));
    } else {
      // A lost database response may hide a successful commit. Keep the private object for reconciliation.
      logger.warn({ storageKey }, 'Retained upload after an uncertain metadata write');
    }
    throw error;
  }
}
