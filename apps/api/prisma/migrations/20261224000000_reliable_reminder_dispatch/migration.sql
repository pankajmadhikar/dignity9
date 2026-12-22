ALTER TABLE "Prescription" ADD COLUMN "approvalKey" TEXT,
ADD COLUMN "approvalDigest" TEXT;

CREATE UNIQUE INDEX "Prescription_visitId_approvalKey_key" ON "Prescription"("visitId", "approvalKey");

CREATE TABLE "ReminderDispatch" (
    "taskId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "dueDate" DATE NOT NULL,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL,
    "queuedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ReminderDispatch_pkey" PRIMARY KEY ("taskId", "version"),
    CONSTRAINT "ReminderDispatch_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "FollowUpTask"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ReminderDispatch_queuedAt_nextAttemptAt_idx" ON "ReminderDispatch"("queuedAt", "nextAttemptAt");

-- Reconcile upcoming tasks from the previous scheduler without sending overdue legacy reminders.
INSERT INTO "ReminderDispatch" ("taskId", "version", "dueDate", "nextAttemptAt")
SELECT t.id, t."reminderVersion", t."dueDate",
       ((t."dueDate" + TIME '09:00') AT TIME ZONE
        (CASE WHEN c.timezone = 'Asia/Kolkata' THEN 'Asia/Kolkata' ELSE 'UTC' END)) AT TIME ZONE 'UTC'
FROM "FollowUpTask" t
JOIN "Clinic" c ON c.id = t."clinicId"
WHERE t.status IN ('PENDING', 'RESCHEDULED')
  AND ((t."dueDate" + TIME '09:00') AT TIME ZONE
       (CASE WHEN c.timezone = 'Asia/Kolkata' THEN 'Asia/Kolkata' ELSE 'UTC' END)) > CURRENT_TIMESTAMP;
