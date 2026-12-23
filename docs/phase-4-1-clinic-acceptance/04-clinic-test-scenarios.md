# 04 — Fictional clinic scenarios

Run these in an isolated demo with a practicing receptionist, doctor and laboratory worker, each using their own demo role. Ask the participant to work independently before showing the next step. Record elapsed time, navigation/extra clicks, help required and whether the expected outcome was reached. Use names and contact details reserved for the fixture; do not send provider messages or enter real patient data.

| Scenario | Task and pass condition |
|---|---|
| Reception registration | Register **Asha Demo** with fixture mobile `9234567041` and recorded age 32. Try entering it again; open the duplicate warning's existing record without creating an unintended duplicate. |
| Existing patient lookup | Find **Ravi Demo** at `9234567042` by name fragment and formatted mobile. Confirm name/code before checking in. Switch back to Asha and confirm Ravi's intake values are not present. |
| Queue handoff | Add one visit per patient; doctor sees the new queue row without a manual reload. Open the next eligible patient, start their visit, confirm identity, and verify another active consultation cannot be started concurrently. |
| Consultation and recovery | Enter clearly fictional complaints, findings and notes. Enable draft saving, disconnect the API, and verify the state remains unsaved. Reconnect, save, close and reopen. Try the same scenario with an expired session. |
| Prescription creation | Use a fictional medicine label or template, reorder and remove a row, and check what changed. Add sample instructions. Ask the doctor to explain which fields they would review before issuing. |
| Approval and print | At review, check identity, rows, lab tests and follow-up. Approve explicitly and retrieve v1. Correct a clearly fictional wording detail and confirm v1 and v2 are separate. Complete the physical print check in [02](02-printing-validation.md). |
| Laboratory workflow | Order **Fictional Training Report** on Asha's visit. Lab uploads the synthetic PDF; the doctor reviews it. Reception cannot open the file before review. Confirm the correct patient's history and share link show the reviewed report. |
| History and follow-up | During a new visit, open Asha's earlier prescription/report and return without losing current edits. Schedule a follow-up with consent off; confirm due date/status and that no message was sent. |

API/browser rehearsals covered key outcomes, including local upload and chart restore, role checks, draft recovery, approval, corrections and follow-ups. They do not score clinician comfort, navigation efficiency or printed readability.
