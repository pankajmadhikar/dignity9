# 04 — Vitals

The Desk labels BP in mmHg, pulse in bpm, temperature in °F, weight in kg, height in cm, SpO₂ as a percentage and glucose in mg/dL. Registration does not require readings. Paired blood pressure and numeric limits use existing server validation; the intake and repeat form also expose numeric input constraints. The existing source selector supports patient-reported readings. Respiratory rate is not part of the current schema.

Reception and administrators can now use **Record vitals** on an eligible waiting or called visit. The dialog shows the patient, code and token. [`POST /api/visits/:id/vitals`](../../apps/api/src/modules/consultations/routes.ts) checks the clinic, submitted patient ID and live queue state before appending a new reading. Doctors still use their existing assigned-consultation path; Lab cannot record vitals. Previous readings are retained with their timestamps and original recorder.

Tests checked wrong-patient and cross-clinic rejection, invalid SpO₂, Lab denial, refusal after the doctor starts, and two retained readings. No new clinical interpretations were added. An otherwise valid repeat request whose success response is lost is not idempotent; staff should check the latest reading before retrying.
