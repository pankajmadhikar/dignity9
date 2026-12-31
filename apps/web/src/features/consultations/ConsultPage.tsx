import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useBlocker, useParams } from 'react-router-dom';
import { api, ApiError } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
import { useCatalogue } from '@/features/analytics/CatalogueEditor';
import { formatDay, formatMobile, formatWhen, patientLine, todayYmd, vitalSummary, ymd } from '@/lib/format';
import type { ClinicalAlert, Consultation, LabOrder, Patient, Prescription, RxItem, Vital } from '@/types';
import { Badge, Banner, Button, Card, Field, Modal, Select, TextArea, TextInput } from '@/components/ui';
import { PrescriptionTemplates } from './PrescriptionTemplates';
import { CatalogueInput } from './CatalogueInput';
import { ConsultationHistory } from './ConsultationHistory';

type VisitPayload = {
  access: 'clinical' | 'operational' | 'laboratory';
  visit: {
    id: string;
    chiefComplaint: string | null;
    createdAt: string;
    patient: Patient;
    doctor: { id: string; name: string } | null;
    vitals: Vital[];
    queue: { id: string; status: string; tokenNumber: number } | null;
    consultation: Consultation | null;
    followUp: { dueDate: string | null; instructions: string | null; revision: string | null } | null;
    prescriptions: Prescription[];
    labOrders: LabOrder[];
    alerts: ClinicalAlert[];
  };
};

type SavedVisit = Pick<VisitPayload['visit'], 'chiefComplaint' | 'consultation' | 'followUp' | 'prescriptions' | 'labOrders' | 'queue'> & {
  approval?: { id: string; version: number; replayed: boolean } | null;
};

const emptyItem = (): RxItem => ({
  medicineName: '',
  brandName: '',
  strength: '',
  dosage: '',
  frequency: '',
  duration: '',
  route: '',
  quantity: '',
  formulation: '',
  instructions: '',
  mealTiming: null,
});

export function ConsultPage() {
  const { id = '' } = useParams();
  return <VisitConsultation key={id} id={id} />;
}

const timingLabels = { BEFORE_FOOD: 'Before food', AFTER_FOOD: 'After food', WITH_FOOD: 'With food' };
const vitalFields = [
  ['systolic', 'BP systolic'],
  ['diastolic', 'BP diastolic'],
  ['temperatureF', 'Temperature °F'],
  ['pulse', 'Pulse'],
  ['heightCm', 'Height cm'],
  ['weightKg', 'Weight kg'],
] as const;

function VisitConsultation({ id }: { id: string }) {
  const { user, refresh } = useAuth();
  useCatalogue(user?.role === 'DOCTOR');
  const visitPath = `/api/visits/${id}?history=0`;
  const complaintInput = useRef<HTMLInputElement>(null);
  const medicineInputs = useRef<Array<HTMLInputElement | null>>([]);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const addTestInput = useRef<HTMLInputElement>(null);
  const lastEditorInput = useRef<HTMLElement | null>(null);
  const approvalAttempt = useRef<{ payload: string; key: string } | null>(null);
  const [data, setData] = useState<VisitPayload | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [reason, setReason] = useState('');
  const [complaint, setComplaint] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [symptomChoice, setSymptomChoice] = useState('');
  const [choiceDuration, setChoiceDuration] = useState('');
  const [symptomDuration, setSymptomDuration] = useState('');
  const [examination, setExamination] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [diagnosisChoice, setDiagnosisChoice] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [treatmentPlan, setTreatmentPlan] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpInstructions, setFollowUpInstructions] = useState('');
  const [prescriptionNotes, setPrescriptionNotes] = useState('');
  const [items, setItems] = useState<RxItem[]>([emptyItem()]);
  const [labTests, setLabTests] = useState<string[]>([]);
  const [testName, setTestName] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyButton = useRef<HTMLButtonElement>(null);
  const [dirty, setDirty] = useState(false);
  const [autoSave, setAutoSave] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [signInRequired, setSignInRequired] = useState(false);
  const [signInError, setSignInError] = useState('');
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (dirty || busy) && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!dirty && !busy) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const payload = await api<VisitPayload>(visitPath, { signal: request.signal });
        if (!request.signal.aborted) apply(payload);
      } catch (err) {
        if (!request.signal.aborted) setError(err instanceof Error ? err.message : 'Could not open the visit');
      }
    }
    void load();
    return () => request.abort();
  }, [visitPath]);

  useEffect(() => {
    if (reviewing) reviewHeading.current?.focus();
  }, [reviewing]);

  const canAutoSave = user?.role === 'DOCTOR' && data?.visit.doctor?.id === user.id
    && data.visit.queue?.status === 'IN_CONSULTATION' && data.visit.consultation?.status !== 'FINALIZED';
  const pendingFields = Boolean(testName.trim() || symptomChoice.trim() || choiceDuration.trim() || diagnosisChoice.trim()
    || items.some((item) => !item.medicineName.trim() && hasMedicineDetails(item)));
  const draftPayload = autoSave && dirty && canAutoSave && !pendingFields ? JSON.stringify(body()) : null;

  useEffect(() => {
    if (!draftPayload || busy || reviewing || historyOpen || signInRequired || blocker.state === 'blocked') return;
    const timer = window.setTimeout(() => void save(false, draftPayload), 2000);
    return () => window.clearTimeout(timer);
  }, [draftPayload, data, busy, reviewing, historyOpen, signInRequired, blocker.state]);

  function apply(payload: VisitPayload) {
    const note = payload.visit.consultation;
    const rx = payload.visit.prescriptions[0];
    setData(payload);
    setComplaint(payload.visit.chiefComplaint ?? '');
    setSymptoms(note?.symptoms ?? '');
    setSymptomDuration(note?.symptomDuration ?? '');
    setExamination(note?.examination ?? '');
    setDiagnosis(note?.diagnosis ?? '');
    setClinicalNotes(note?.clinicalNotes ?? '');
    setTreatmentPlan(note?.treatmentPlan ?? '');
    setFollowUpDate(payload.visit.followUp?.dueDate ? ymd(payload.visit.followUp.dueDate) : '');
    setFollowUpInstructions(payload.visit.followUp?.instructions ?? '');
    setPrescriptionNotes(rx?.notes ?? '');
    setItems(rx?.items?.length ? rx.items : [emptyItem()]);
    setLabTests(note?.draftLabTests ?? []);
    setDirty(false);
  }

  function body() {
    const savedFollowUp = data?.visit.followUp;
    const unchangedDate = followUpDate === ymd(savedFollowUp?.dueDate);
    const unchangedInstructions = followUpInstructions === (savedFollowUp?.instructions ?? '');
    return {
      chiefComplaint: complaint,
      symptoms,
      symptomDuration,
      examination,
      diagnosis,
      clinicalNotes,
      treatmentPlan,
      followUpDate: unchangedDate ? undefined : followUpDate || null,
      followUpInstructions: unchangedInstructions ? undefined : followUpInstructions,
      prescriptionNotes,
      items: items
        .filter((item) => item.medicineName.trim())
        .map((item) => ({
          medicineName: item.medicineName.trim(),
          brandName: item.brandName?.trim() || null,
          strength: item.strength || null,
          dosage: item.dosage || null,
          frequency: item.frequency || null,
          duration: item.duration || null,
          route: item.route || null,
          quantity: item.quantity || null,
          formulation: item.formulation || null,
          instructions: item.instructions || null,
          mealTiming: item.mealTiming ?? null,
        })),
      labTests,
      reason: reason || null,
      expectedUpdatedAt: data?.visit.consultation?.updatedAt ?? null,
      expectedFollowUpRevision: savedFollowUp?.revision ?? null,
    };
  }

  async function save(finalize: boolean, automaticDraft?: string) {
    if (!data || busy) return;
    if (!automaticDraft && !validatePendingFields()) return;
    setAutoSaving(Boolean(automaticDraft));
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = automaticDraft ?? JSON.stringify(body());
      if (finalize && approvalAttempt.current?.payload !== payload) {
        approvalAttempt.current = { payload, key: crypto.randomUUID() };
      }
      const key = finalize ? approvalAttempt.current?.key : undefined;
      const saved = await api<SavedVisit>(
        `/api/visits/${id}/${finalize ? 'finalize' : 'consultation'}`,
        { method: finalize ? 'POST' : 'PUT', body: payload, headers: key ? { 'Idempotency-Key': key } : undefined },
      );
      approvalAttempt.current = null;
      const { approval, ...savedVisit } = saved;
      apply({ ...data, visit: { ...data.visit, ...savedVisit } });
      setCorrecting(false);
      setReviewing(false);
      setReason('');
      setNotice(finalize ? 'Record approved. You can print the prescription.' : 'Draft saved.');
      if (finalize && approval) setNotice(`Record approved. Prescription v${approval.version} is ready to print.`);
    } catch (err) {
      setAutoSave(false);
      if (err instanceof ApiError && err.status === 401) {
        setReviewing(false);
        setSignInRequired(true);
        setSignInError('');
      }
      const message = err instanceof Error ? err.message : 'Could not save';
      const outcomeUnknown = finalize && (!(err instanceof ApiError) || err.status >= 500);
      setError(outcomeUnknown ? 'We couldn’t tell if the prescription was approved. Click the approval button again without making any changes. This won’t create a second prescription.'
        : automaticDraft ? `Automatic draft saving stopped. Your edits are still open. ${message}` : message);
    } finally {
      setBusy(false);
      setAutoSaving(false);
    }
  }

  async function startVisit(queueId: string) {
    setBusy(true);
    setError('');
    try {
      await api(`/api/queue/${queueId}/start`, { method: 'POST' });
      apply(await api<VisitPayload>(visitPath));
      requestAnimationFrame(() => complaintInput.current?.focus());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the consultation');
    } finally {
      setBusy(false);
    }
  }

  function addMedicine() {
    const index = items.length;
    setItems((current) => [...current, emptyItem()]);
    requestAnimationFrame(() => medicineInputs.current[index]?.focus());
  }

  function addSymptom(value: string) {
    const name = value.trim();
    if (!name) return;
    const entry = choiceDuration.trim() ? `${name} — ${choiceDuration.trim()}` : name;
    const updated = [symptoms.trimEnd(), entry].filter(Boolean).join('\n');
    if (updated.length > 4000) {
      setError('Symptoms exceed the maximum length of 4,000 characters.');
      return;
    }
    setSymptoms(updated);
    setSymptomChoice('');
    setChoiceDuration('');
    setDirty(true);
  }

  function addTest(value: string) {
    const name = value.trim();
    if (name.length < 2 || labTests.length >= 20) return;
    const tests = [...labTests, ...(data?.visit.labOrders.map((order) => order.testName) ?? [])];
    if (tests.some((test) => test.toLowerCase() === name.toLowerCase())) {
      setError('That test is already listed for this visit.');
      return;
    }
    setLabTests([...labTests, name]);
    setDirty(true);
    setTestName('');
    addTestInput.current?.focus();
  }

  function addDiagnosis(value: string) {
    if (!value.trim()) return;
    const updated = [diagnosis.trim(), value.trim()].filter(Boolean).join('\n');
    if (updated.length > 1000) {
      setError('Diagnoses exceed the maximum length of 1,000 characters.');
      return;
    }
    setDiagnosis(updated);
    setDiagnosisChoice('');
    setDirty(true);
  }

  function validatePendingFields() {
    setError('');
    if (items.some((item) => !item.medicineName.trim() && hasMedicineDetails(item))) {
      setError('Enter a medicine name for each completed row, or remove the unfinished row.');
      return false;
    }
    if (testName.trim()) {
      setError('Add the test to the list, or clear the test field before saving.');
      addTestInput.current?.focus();
      return false;
    }
    if (symptomChoice.trim() || choiceDuration.trim()) {
      setError('Add the symptom to the chart, or clear its search and duration fields before saving.');
      return false;
    }
    if (diagnosisChoice.trim()) {
      setError('Add the diagnosis to the chart, or clear its search field before saving.');
      return false;
    }
    return true;
  }

  function openReview() {
    if (!validatePendingFields()) return;
    setReviewing(true);
  }

  function closeReview() {
    if (busy) return;
    setReviewing(false);
    requestAnimationFrame(() => reviewButton.current?.focus());
  }

  if (!data && !error) return <p role="status" className="text-sm text-slate-500">Opening the chart…</p>;
  if (!data) return <div className="space-y-2">
    <Banner>{error}</Banner>
    <Button variant="secondary" onClick={() => window.location.reload()}>Retry opening chart</Button>
  </div>;

  const doctorOwnsVisit = user?.role === 'DOCTOR' && data.visit.doctor?.id === user.id;
  const clinical = doctorOwnsVisit && (data.visit.queue?.status === 'IN_CONSULTATION' || data.visit.consultation?.status === 'FINALIZED');
  const queue = data.visit.queue;
  const canStart = user?.role === 'DOCTOR' && (!data.visit.doctor || doctorOwnsVisit)
    && queue && ['WAITING', 'REGISTERED', 'CALLED'].includes(queue.status);
  const locked = data.visit.consultation?.status === 'FINALIZED' && !correcting;
  const latestApproved = data.visit.prescriptions.find((item) => item.status === 'APPROVED');
  const patient = data.visit.patient;

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(13rem,0.34fr)_minmax(0,1fr)]">
      <aside aria-label="Patient and visit context" className="min-w-0 break-words rounded-lg border border-line bg-card lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-auto">
        <Card className="rounded-none border-0 p-4">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{patient.patientCode}</div>
          <h2 className="font-serif text-3xl leading-tight">{patient.fullName}</h2>
          <p className="text-sm text-slate-500">{patientLine(patient)}</p>
          {(patient.dateOfBirth || patient.mobile) && <p className="mt-1 text-xs text-slate-600">
            {[patient.dateOfBirth && `Born ${formatDay(patient.dateOfBirth)}`, patient.mobile && formatMobile(patient.mobile)].filter(Boolean).join(' · ')}
          </p>}
          {patient.allergies && <p className="mt-2 text-sm text-rose-800"><strong>Allergies:</strong> {patient.allergies}</p>}
          {patient.medicalHistory && data.access === 'clinical' && <details className="mt-2 text-sm">
            <summary className="font-medium">Medical history</summary>
            <p className="mt-1 whitespace-pre-wrap">{patient.medicalHistory}</p>
          </details>}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {data.access === 'clinical' && <Button ref={historyButton} variant="secondary" onClick={() => setHistoryOpen(true)}>Patient history</Button>}
            <Link className="text-sm text-teal underline" to={`/patients/${patient.id}`}>Full profile</Link>
          </div>
        </Card>
        <Card className="rounded-none border-x-0 border-b-0 p-4">
          <h3 className="text-base">Current vitals</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {data.visit.vitals.slice(0, 1).map((vital) => (
              <li key={vital.id}>
                <div>{vitalSummary(vital)}</div>
                <div className="text-xs text-slate-500">
                  {vital.source === 'PATIENT' ? 'Patient-reported' : 'Measured by staff'}
                  {vital.bmi ? ` · BMI ${vital.bmi}` : ''}
                  {' · '}
                  {formatWhen(vital.recordedAt)}
                </div>
              </li>
            ))}
            {data.visit.vitals.length === 0 && <li className="text-slate-500">No vitals recorded.</li>}
          </ul>
          {data.visit.vitals.length > 1 && <details className="mt-2 text-sm">
            <summary className="cursor-pointer">Earlier readings this visit</summary>
            <ul>{data.visit.vitals.slice(1).map((vital) => <li key={vital.id}>{formatWhen(vital.recordedAt)} · {vitalSummary(vital)}</li>)}</ul>
          </details>}
          {data.visit.followUp?.dueDate && <p className="mt-2 text-sm">Follow-up: {formatDay(data.visit.followUp.dueDate)}</p>}
          {doctorOwnsVisit && data.visit.queue?.status === 'IN_CONSULTATION' && (
            <div className="mt-3 space-y-3">
              <Button variant="secondary" onClick={() => setVitalsOpen(!vitalsOpen)}>{vitalsOpen ? 'Close vitals' : 'Record vitals'}</Button>
              {vitalsOpen && <form className="space-y-3" onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const readings = Object.fromEntries(vitalFields.map(([key]) => [key, form.get(key) === '' ? null : Number(form.get(key))]));
                setBusy(true);
                setError('');
                try {
                  await api(`/api/visits/${id}/vitals`, { method: 'POST', body: JSON.stringify(readings) });
                  setData(await api<VisitPayload>(visitPath));
                  setVitalsOpen(false);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Could not record vitals');
                } finally {
                  setBusy(false);
                }
              }}>
                <div className="grid grid-cols-2 gap-2">
                  {vitalFields.map(([key, label]) => <Field key={key} label={label}>
                    <TextInput type="number" name={key} step={['temperatureF', 'heightCm', 'weightKg'].includes(key) ? '0.1' : '1'} />
                  </Field>)}
                </div>
                <Button disabled={busy}>Save readings</Button>
              </form>}
            </div>
          )}
        </Card>
        <div className={data.visit.alerts.length ? 'space-y-2 px-4 pb-4' : undefined}>
        {data.visit.alerts.map((alert) => (
          <Banner key={alert.id} tone={alert.severity === 'HIGH' ? 'error' : 'info'}>
            {alert.message}
            {clinical && alert.state !== 'RESOLVED' && (
              <button
                className="ml-2 underline"
                onClick={async () => {
                  try {
                    await api(`/api/alerts/${alert.id}/acknowledge`, { method: 'POST' });
                    setData(await api<VisitPayload>(visitPath));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Could not acknowledge the reading');
                  }
                }}
              >
                Acknowledge
              </button>
            )}
          </Banner>
        ))}
        </div>
      </aside>

      <Card className="min-w-0 p-4 sm:p-5" onChangeCapture={(event) => {
        if (event.target instanceof HTMLElement && event.target.closest('[data-editor-preference], [data-template-controls]')) return;
        if (event.target instanceof HTMLElement) lastEditorInput.current = event.target;
        setDirty(true);
      }}>
        {data.access !== 'clinical' ? (
          <div className="space-y-3 text-sm">
            <p>This visit is open for queue and vitals. Diagnosis, notes, and medicine details stay with the treating doctor.</p>
            <p className="text-slate-600">Complaint: {data.visit.chiefComplaint}</p>
            {latestApproved && user?.role !== 'LAB' && (
              <a href={`/api/prescriptions/${latestApproved.id}/pdf`} target="_blank" rel="noreferrer">
                <Button>Print approved prescription</Button>
              </a>
            )}
          </div>
        ) : (
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl">Visit workspace</h2>
                <p className="text-sm text-slate-500">{formatWhen(data.visit.createdAt)} · {data.visit.doctor?.name ?? user?.name}</p>
              </div>
              <Badge value={locked ? 'APPROVED' : 'DRAFT'}>
                {reviewing ? 'Pending review' : correcting ? 'Draft correction' : locked ? 'Approved' : data.visit.consultation ? 'Draft' : 'New visit'}
              </Badge>
            </div>
            {notice && <Banner tone="info">{notice}</Banner>}
            {error && <Banner>{error}</Banner>}
            {canStart && queue && <Button disabled={busy} onClick={() => void startVisit(queue.id)}>Start consultation</Button>}
            {locked && (
              <Banner tone="info">
                This record is finalized. Corrections keep the original and require a reason.
                {clinical && <Button className="ml-3" variant="secondary" onClick={() => setCorrecting(true)}>Correct record</Button>}
              </Banner>
            )}
            {locked && latestApproved && user?.role === 'DOCTOR'
              && data.visit.doctor?.id === user.id
              && data.visit.labOrders.some((order) => order.status !== 'CANCELLED')
              && <LabPayment key={latestApproved.id} prescriptionId={latestApproved.id} />}
            {clinical && !locked && <p className="text-sm text-slate-600">Save a draft to resume later. Approval requires a complaint or clinical finding. Name any medicine row you start.</p>}
            <nav aria-label="Consultation sections" className="section-links border-b border-line pb-1">
              {[['findings', 'Findings'], ['prescription', 'Prescription'], ['tests', 'Lab tests'], ['follow-up', 'Follow-up']].map(([section, label]) => (
                <button key={section} type="button" className="min-h-9 underline-offset-4 hover:underline" onClick={() => {
                  document.getElementById(`visit-${section}`)?.focus();
                }}>{label}</button>
              ))}
            </nav>
            <h3 id="visit-findings" tabIndex={-1} className="text-lg">Complaints and findings</h3>
            <Field label="Chief complaint">
              <CatalogueInput inputRef={complaintInput} kind="SYMPTOM" label="Chief complaint" maxLength={500} value={complaint} disabled={busy || locked || !clinical} onChange={(value) => { setComplaint(value); setDirty(true); }} />
            </Field>
            {clinical && !locked && (
              <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,9rem)_auto]">
                <Field label="Find a symptom">
                  <CatalogueInput kind="SYMPTOM" label="Find a symptom" value={symptomChoice} onChange={(value) => { setSymptomChoice(value); setDirty(true); }} disabled={busy} />
                </Field>
                <Field label="Duration for this symptom">
                  <TextInput list="symptom-duration" maxLength={80} value={choiceDuration} onChange={(event) => setChoiceDuration(event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addSymptom(symptomChoice); } }} />
                </Field>
                <Button variant="secondary" disabled={!symptomChoice.trim()} onClick={() => addSymptom(symptomChoice)}>Add symptom</Button>
              </div>
            )}
            <Field label="Symptoms">
              <TextArea rows={2} className="min-h-16" value={symptoms} maxLength={4000} placeholder="Add symptoms above, or edit and remove entries here." disabled={locked || !clinical} onChange={(event) => setSymptoms(event.target.value)} />
            </Field>
            {(symptomDuration || (clinical && !locked)) && <Field label="Visit-wide symptom duration (optional)">
              <TextInput list="symptom-duration" value={symptomDuration} disabled={locked || !clinical} onChange={(event) => setSymptomDuration(event.target.value)} />
            </Field>}
            {clinical && !locked && <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <Field label="Find a diagnosis">
                <CatalogueInput kind="DIAGNOSIS" label="Find a diagnosis" value={diagnosisChoice} disabled={busy}
                  onChange={(value) => { setDiagnosisChoice(value); setDirty(true); }} onCommit={addDiagnosis} />
              </Field>
              <Button variant="secondary" disabled={!diagnosisChoice.trim()} onClick={() => addDiagnosis(diagnosisChoice)}>Add diagnosis</Button>
            </div>}
            <Field label="Diagnosis">
              <TextArea rows={2} className="min-h-16" maxLength={1000} value={diagnosis} placeholder="Enter or edit diagnoses, one per line." disabled={locked || !clinical} onChange={(event) => setDiagnosis(event.target.value)} />
            </Field>
            <details className="space-y-3 rounded-md bg-paper p-3">
              <summary className="cursor-pointer text-sm font-medium">Examination, clinical notes and treatment plan</summary>
              <Field label="Examination"><TextArea value={examination} disabled={locked || !clinical} onChange={(event) => setExamination(event.target.value)} /></Field>
              <Field label="Clinical notes"><TextArea value={clinicalNotes} disabled={locked || !clinical} onChange={(event) => setClinicalNotes(event.target.value)} /></Field>
              <Field label="Treatment plan"><TextArea value={treatmentPlan} disabled={locked || !clinical} onChange={(event) => setTreatmentPlan(event.target.value)} /></Field>
            </details>

            <section className="work-section" aria-labelledby="visit-prescription">
              <h3 id="visit-prescription" tabIndex={-1} className="text-lg">Prescription</h3>
              {clinical && !locked && (
                <div className="mb-3" data-template-controls>
                  <PrescriptionTemplates items={items} occupied={items.filter(hasMedicineDetails).length} onApply={(template) => {
                    setItems((current) => [...current.filter(hasMedicineDetails), ...template.items]);
                    setDirty(true);
                    if (template.advice && !prescriptionNotes.trim()) setPrescriptionNotes(template.advice);
                  }} />
                </div>
              )}
              <div className="space-y-3">
                {items.map((item, index) => (
                  <fieldset key={index} disabled={locked || !clinical} className="min-w-0 rounded-md border border-line bg-paper/60 p-3">
                    <legend className="px-1 text-sm font-semibold text-slate-700">Medicine {index + 1}</legend>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      <Field label="Medicine name"><CatalogueInput inputRef={(input) => { medicineInputs.current[index] = input; }} kind="MEDICINE" label="Medicine name" value={item.medicineName} disabled={busy || locked || !clinical}
                        onChange={(value) => updateItem(index, 'medicineName', value)}
                        onSelect={(label) => {
                          const parts = label.split('|').map((part) => part.trim());
                          const [brand, generic, strength] = parts;
                          const branded = parts.length === 3 && brand && generic && strength && strength.length <= 80;
                          setItems((current) => current.map((row, rowIndex) => rowIndex !== index ? row : {
                            ...row,
                            medicineName: branded ? generic : label,
                            brandName: branded ? brand : null,
                            strength: branded ? strength : row.medicineName === label ? row.strength : '',
                          }));
                          setDirty(true);
                        }} /></Field>
                      <Field label="Brand (optional)"><TextInput maxLength={160} value={item.brandName ?? ''} disabled={locked || !clinical} onChange={(event) => updateItem(index, 'brandName', event.target.value)} /></Field>
                      <Field label="Strength"><TextInput value={item.strength ?? ''} onChange={(event) => updateItem(index, 'strength', event.target.value)} /></Field>
                      <Field label="Dose"><TextInput value={item.dosage ?? ''} onChange={(event) => updateItem(index, 'dosage', event.target.value)} /></Field>
                      <Field label="Frequency"><TextInput value={item.frequency ?? ''} onChange={(event) => updateItem(index, 'frequency', event.target.value)} /></Field>
                      <Field label="Meal timing"><Select value={item.mealTiming ?? ''} onChange={(event) => updateItem(index, 'mealTiming', event.target.value)}>
                        <option value="">Not specified</option>
                        {Object.entries(timingLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </Select></Field>
                      <Field label="Duration"><TextInput value={item.duration ?? ''} onChange={(event) => updateItem(index, 'duration', event.target.value)} /></Field>
                    </div>
                    <div className="mt-2"><Field label="Medicine instructions">
                      <TextInput value={item.instructions ?? ''} onChange={(event) => updateItem(index, 'instructions', event.target.value)} onKeyDown={(event) => {
                        if (event.key === 'Enter' && index === items.length - 1 && item.medicineName.trim() && items.length < 30) {
                          event.preventDefault();
                          addMedicine();
                        }
                      }} />
                    </Field></div>
                    <details className="mt-2 text-sm">
                      <summary className="py-1 font-medium text-teal-dark">
                        Formulation, route and quantity
                        {[item.formulation, item.route, item.quantity].some(Boolean) && <span className="break-words text-slate-600"> · {[item.formulation, item.route, item.quantity].filter(Boolean).join(' · ')}</span>}
                      </summary>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        <Field label="Formulation"><TextInput list="formulation-options" value={item.formulation ?? ''} onChange={(event) => updateItem(index, 'formulation', event.target.value)} /></Field>
                        <Field label="Route"><TextInput value={item.route ?? ''} onChange={(event) => updateItem(index, 'route', event.target.value)} /></Field>
                        <Field label="Quantity"><TextInput value={item.quantity ?? ''} onChange={(event) => updateItem(index, 'quantity', event.target.value)} /></Field>
                      </div>
                    </details>
                    {clinical && !locked && (items.length > 1 || hasMedicineDetails(item)) && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        <Button type="button" variant="ghost" disabled={index === 0} aria-label={`Move medicine ${index + 1} up`} onClick={() => moveMedicine(index, -1)}>Move up</Button>
                        <Button type="button" variant="ghost" disabled={index === items.length - 1} aria-label={`Move medicine ${index + 1} down`} onClick={() => moveMedicine(index, 1)}>Move down</Button>
                        <Button type="button" variant="ghost" className="text-rose-800" onClick={() => {
                          setItems(items.length === 1 ? [emptyItem()] : items.filter((_, itemIndex) => itemIndex !== index));
                          setDirty(true);
                        }}>Remove medicine</Button>
                      </div>
                    )}
                  </fieldset>
                ))}
              </div>
              {clinical && !locked && (
                <Button className="mt-3" variant="secondary" disabled={items.length >= 30} onClick={addMedicine}>
                  Add medicine
                </Button>
              )}
            </section>

            <section className="work-section" aria-labelledby="visit-tests">
              <h3 id="visit-tests" tabIndex={-1} className="text-lg">Laboratory tests</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {labTests.map((test) => (
                  <button key={test} className="rounded-full bg-stone-200 px-3 py-1 text-xs" onClick={() => {
                    setLabTests(labTests.filter((item) => item !== test));
                    setDirty(true);
                  }} disabled={locked || !clinical}>
                    {test} ×
                  </button>
                ))}
                {data.visit.labOrders.map((order) => (
                  <Badge key={order.id} value={order.status}>{order.testName}</Badge>
                ))}
              </div>
              {clinical && !locked && (
                <div className="mt-2 grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <Field label="Laboratory test">
                    <CatalogueInput inputRef={addTestInput} kind="LAB_TEST" label="Laboratory test" value={testName} disabled={busy || labTests.length >= 20} onChange={(value) => { setTestName(value); setDirty(true); }} onCommit={addTest} />
                  </Field>
                  <Button
                    variant="secondary"
                    disabled={labTests.length >= 20}
                    onClick={() => addTest(testName)}
                  >
                    Add test
                  </Button>
                </div>
              )}
            </section>
            <section className="work-section" aria-labelledby="visit-follow-up">
              <h3 id="visit-follow-up" tabIndex={-1} className="text-lg">Advice and follow-up</h3>
              <Field label="Prescription instructions">
                <TextArea value={prescriptionNotes} disabled={locked || !clinical} onChange={(event) => setPrescriptionNotes(event.target.value)} />
              </Field>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <Field label="Follow-up date">
                  <div className="flex gap-2">
                    <TextInput type="date" value={followUpDate} disabled={locked || !clinical} onChange={(event) => setFollowUpDate(event.target.value)} />
                    {clinical && !locked && (
                      <Button type="button" variant="secondary" onClick={() => { setFollowUpDate(todayYmd()); setDirty(true); }}>
                        Today
                      </Button>
                    )}
                  </div>
                </Field>
                <Field label="Follow-up instructions">
                  <TextInput value={followUpInstructions} disabled={locked || !clinical} onChange={(event) => setFollowUpInstructions(event.target.value)} />
                </Field>
              </div>
            </section>

            {correcting && (
              <Field label="Reason for the correction">
                <TextInput value={reason} onChange={(event) => setReason(event.target.value)} placeholder="What was wrong, and what changed" />
              </Field>
            )}

            {clinical && (
              <div className="z-10 flex flex-wrap items-center gap-2 border-t border-line bg-card py-2 sm:sticky sm:bottom-0">
                {!locked && data.visit.consultation?.status !== 'FINALIZED' && (
                  <Button variant="secondary" disabled={busy} onClick={() => void save(false)}>Save draft</Button>
                )}
                {!locked && (
                  <Button ref={reviewButton} disabled={busy || (correcting && reason.trim().length < 5)} onClick={openReview}>
                    {correcting ? 'Review correction' : 'Review prescription'}
                  </Button>
                )}
                {canAutoSave && <label data-editor-preference className="flex items-center gap-2 px-1 text-sm">
                  <input type="checkbox" checked={autoSave} onChange={(event) => setAutoSave(event.target.checked)} />
                  Automatically save unfinished drafts for this visit
                </label>}
                {!locked && <p className="w-full text-sm text-slate-600" role="status">
                  {busy ? (autoSaving ? 'Saving draft automatically…' : 'Saving to clinic…')
                    : dirty ? (autoSave && pendingFields ? 'Unsaved changes. Finish or clear the open entry before the draft can save.' : 'Unsaved changes.')
                    : data.visit.consultation?.status === 'DRAFT'
                      ? `Draft saved to clinic · ${formatWhen(data.visit.consultation.updatedAt)}`
                      : correcting ? 'Approved version unchanged.' : 'No changes saved for this visit yet.'}
                </p>}
              </div>
            )}
            {latestApproved && <div className="flex flex-wrap gap-2">
              {data.visit.prescriptions.filter((item) => item.status === 'APPROVED').map((item) => (
                <Button key={item.id} asChild variant="secondary">
                  <a href={`/api/prescriptions/${item.id}/pdf`} target="_blank" rel="noreferrer">Print prescription v{item.version}</a>
                </Button>
              ))}
            </div>}
          </fieldset>
        )}
      </Card>
      <datalist id="formulation-options">{['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Drops', 'Cream', 'Injection'].map((label) => <option key={label} value={label} />)}</datalist>
      <datalist id="symptom-duration">{['Since today', '1 day', '2 days', '3 days', '1 week', '2 weeks', '1 month'].map((label) => <option key={label} value={label} />)}</datalist>
      {historyOpen && <ConsultationHistory patientId={patient.id} visitId={id} patientName={patient.fullName}
        onClose={() => setHistoryOpen(false)} onReturnFocus={() => historyButton.current?.focus()} />}
      {reviewing && <Modal title="Review prescription" onClose={closeReview}>
        <div className="max-h-[65vh] space-y-3 overflow-auto break-words text-sm">
          <h3 className="font-semibold" tabIndex={-1} ref={reviewHeading}>{patient.fullName} · {patient.patientCode}</h3>
          {error && <Banner>{error}</Banner>}
          {complaint.trim() && <p>Complaint: {complaint}</p>}
          {symptoms.trim() && <p className="whitespace-pre-line">Symptoms: {symptoms}</p>}
          {examination.trim() && <p className="whitespace-pre-line">Examination findings: {examination}</p>}
          {data.visit.vitals[0] && <p>Latest vitals: {vitalSummary(data.visit.vitals[0])}</p>}
          {diagnosis.trim() && <p className="whitespace-pre-line">Diagnosis: {diagnosis}</p>}
          {items.some((item) => item.medicineName.trim()) ? <ol className="list-decimal space-y-2 pl-5">
            {items.filter((item) => item.medicineName.trim()).map((item, index) => (
              <li key={index}>
                <p className="font-semibold">{[item.brandName ? `${item.brandName} (${item.medicineName})` : item.medicineName, item.strength, item.formulation].filter(Boolean).join(' · ')}</p>
                <p>{[item.dosage, item.frequency, item.mealTiming && timingLabels[item.mealTiming], item.duration, item.route, item.quantity].filter(Boolean).join(' · ')}</p>
                {item.instructions && <p>{item.instructions}</p>}
              </li>
            ))}
          </ol> : <p>No medicines prescribed.</p>}
          {prescriptionNotes && <p>Patient advice: {prescriptionNotes}</p>}
          {(data.visit.labOrders.length > 0 || labTests.length > 0) && <p>Tests: {[...data.visit.labOrders.map((order) => order.testName), ...labTests].join(', ')}</p>}
          <p>{followUpDate ? `Follow-up: ${followUpDate}${followUpInstructions ? ` · ${followUpInstructions}` : ''}` : 'No follow-up scheduled.'}</p>
          <p className="text-slate-600">Approval uses the name, registration details and any signature saved in your prescription profile.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={busy} onClick={closeReview}>Back to editing</Button>
            <Button disabled={busy} onClick={() => void save(true)}>{correcting ? 'Approve correction' : 'Approve and complete'}</Button>
          </div>
        </div>
      </Modal>}
      {signInRequired && user && <Modal title="Sign in to continue" onClose={() => { if (!busy) setSignInRequired(false); }}>
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          const password = new FormData(event.currentTarget).get('password');
          setBusy(true);
          setSignInError('');
          try {
            await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: user.email, password }) });
            await refresh();
            setSignInRequired(false);
            setError('');
            setNotice('Signed in again. Review and save your changes when ready.');
          } catch (err) {
            setSignInError(err instanceof Error ? err.message : 'Could not sign in');
          } finally {
            setBusy(false);
          }
        }}>
          <p className="text-sm">Your edits are still in this tab. Sign back in as {user.email} to finish.</p>
          <Field label="Password"><TextInput name="password" type="password" autoComplete="current-password" required /></Field>
          {signInError && <Banner>{signInError}</Banner>}
          <Button disabled={busy}>Sign in</Button>
        </form>
      </Modal>}
      {blocker.state === 'blocked' && <Modal title="Leave consultation?" onClose={() => blocker.reset()} onCloseAutoFocus={(event) => {
        if (lastEditorInput.current?.isConnected) {
          event.preventDefault();
          lastEditorInput.current.focus();
        }
      }}>
        <p className="text-sm">{busy ? 'A save is in progress. Wait for the result before leaving.' : 'Changes not saved to the record will be lost.'}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => blocker.reset()}>Keep editing</Button>
          <Button variant="danger" disabled={busy} onClick={() => blocker.proceed()}>Leave without saving</Button>
        </div>
      </Modal>}
    </div>
  );

  function updateItem(index: number, key: keyof RxItem, value: string) {
    const fieldValue = key === 'mealTiming' && value === '' ? null : value;
    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      if (key === 'medicineName' && item.brandName && item.medicineName !== value) {
        return { ...item, medicineName: value, brandName: null, strength: '' };
      }
      return { ...item, [key]: fieldValue };
    }));
    setDirty(true);
  }

  function moveMedicine(index: number, offset: number) {
    setItems((current) => {
      const updated = [...current];
      [updated[index], updated[index + offset]] = [updated[index + offset], updated[index]];
      return updated;
    });
    setDirty(true);
  }
}

function hasMedicineDetails(item: RxItem) {
  return [item.medicineName, item.brandName, item.formulation, item.strength, item.dosage, item.frequency, item.duration,
    item.route, item.quantity, item.instructions, item.mealTiming].some((value) => Boolean(value?.trim()));
}

function LabPayment({ prescriptionId }: { prescriptionId: string }) {
  const [requested, setRequested] = useState(false);
  const payment = useQuery({
    queryKey: ['lab-payment', prescriptionId],
    queryFn: ({ signal }) => api<{ payment: { payee: string; qr: string } | null }>(`/api/prescriptions/${prescriptionId}/lab-payment`, { signal }),
    enabled: requested,
    retry: false,
  });

  return (
    <section className="space-y-2 rounded-lg border border-line bg-paper p-3 text-sm" aria-label="Lab payment">
      <h3 className="font-semibold">Lab payment</h3>
      {!requested && <Button variant="secondary" onClick={() => setRequested(true)}>Show payment QR</Button>}
      {requested && payment.isPending && <p role="status">Loading payment QR…</p>}
      {payment.isError && <Button variant="secondary" onClick={() => void payment.refetch()}>Retry loading payment QR</Button>}
      {payment.data && (payment.data.payment ? <>
        <p>Payee: {payment.data.payment.payee}</p>
        <img src={payment.data.payment.qr} alt="Hospital lab payment QR code" width={200} height={200} className="bg-white p-2" />
        <p>Confirm the amount with the lab. Scanning does not mark the order paid.</p>
      </> : <p>Online lab payment is not set up. Please check with the lab.</p>)}
    </section>
  );
}
