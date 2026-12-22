CREATE INDEX "PrescriptionItem_prescriptionId_sortOrder_idx" ON "PrescriptionItem"("prescriptionId", "sortOrder");
CREATE INDEX "LabReport_labOrderId_reportedAt_idx" ON "LabReport"("labOrderId", "reportedAt");
