-- CreateEnum
CREATE TYPE "CatalogueKind" AS ENUM ('SYMPTOM', 'DIAGNOSIS', 'MEDICINE', 'LAB_TEST');

-- AlterEnum
ALTER TYPE "FollowUpStatus" ADD VALUE 'CANCELLED';

-- AlterTable
ALTER TABLE "Consultation" ADD COLUMN     "draftLabTests" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "symptomDuration" TEXT;

-- AlterTable
ALTER TABLE "Prescription" ADD COLUMN     "followUpInstructions" TEXT,
ADD COLUMN     "printSnapshot" JSONB;

-- AlterTable
ALTER TABLE "PrescriptionItem" ADD COLUMN     "mealTiming" TEXT;

-- AlterTable
ALTER TABLE "FollowUpTask" ADD COLUMN     "reminderVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "occurrenceKey" TEXT;

-- CreateTable
CREATE TABLE "CatalogueEntry" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "kind" "CatalogueKind" NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "CatalogueEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrescriptionTemplate" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "advice" TEXT,

    CONSTRAINT "PrescriptionTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CatalogueEntry_clinicId_kind_label_key" ON "CatalogueEntry"("clinicId", "kind", "label");

-- CreateIndex
CREATE UNIQUE INDEX "PrescriptionTemplate_clinicId_name_key" ON "PrescriptionTemplate"("clinicId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_occurrenceKey_key" ON "Notification"("occurrenceKey");

-- AddForeignKey
ALTER TABLE "CatalogueEntry" ADD CONSTRAINT "CatalogueEntry_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionTemplate" ADD CONSTRAINT "PrescriptionTemplate_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
