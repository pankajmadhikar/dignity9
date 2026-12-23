BEGIN;

ALTER TABLE "Visit" DROP CONSTRAINT "Visit_patientId_fkey";
ALTER TABLE "LabOrder" DROP CONSTRAINT "LabOrder_visitId_fkey";
ALTER TABLE "LabReport" DROP CONSTRAINT "LabReport_patientId_fkey",
DROP CONSTRAINT "LabReport_visitId_fkey",
DROP CONSTRAINT "LabReport_labOrderId_fkey";

CREATE UNIQUE INDEX "Patient_id_clinicId_key" ON "Patient"("id", "clinicId");
CREATE UNIQUE INDEX "Visit_id_clinicId_patientId_key" ON "Visit"("id", "clinicId", "patientId");
CREATE UNIQUE INDEX "LabOrder_id_clinicId_patientId_visitId_key" ON "LabOrder"("id", "clinicId", "patientId", "visitId");
CREATE UNIQUE INDEX "Prescription_visitId_version_key" ON "Prescription"("visitId", "version");
DROP INDEX "Prescription_visitId_version_idx";

ALTER TABLE "Visit" ADD CONSTRAINT "Visit_patientId_clinicId_fkey"
FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_visitId_clinicId_patientId_fkey"
FOREIGN KEY ("visitId", "clinicId", "patientId") REFERENCES "Visit"("id", "clinicId", "patientId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_patientId_clinicId_fkey"
FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_visitId_clinicId_patientId_fkey"
FOREIGN KEY ("visitId", "clinicId", "patientId") REFERENCES "Visit"("id", "clinicId", "patientId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_labOrderId_clinicId_patientId_visitId_fkey"
FOREIGN KEY ("labOrderId", "clinicId", "patientId", "visitId") REFERENCES "LabOrder"("id", "clinicId", "patientId", "visitId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_order_requires_visit" CHECK ("labOrderId" IS NULL OR "visitId" IS NOT NULL);

COMMIT;
