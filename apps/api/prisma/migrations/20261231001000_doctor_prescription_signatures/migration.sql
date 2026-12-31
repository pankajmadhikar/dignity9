ALTER TABLE "User" ADD COLUMN "prescriptionPhone" TEXT;

CREATE TABLE "DoctorSignature" (
  "doctorId" TEXT NOT NULL PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "strokes" JSONB NOT NULL
);

CREATE TABLE "PrescriptionSignature" (
  "prescriptionId" TEXT NOT NULL PRIMARY KEY REFERENCES "Prescription"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "strokes" JSONB NOT NULL
);
