import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router-dom';
import { api, ApiError } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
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

  async function save(finalize: boolean) {
    if (!data || busy) return;
    if (!validatePendingFields()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = JSON.stringify(body());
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
      if (err instanceof ApiError && err.status === 401) {
        setReviewing(false);
        setSignInRequired(true);
        setSignInError('');
      }
      const message = err instanceof Error ? err.message : 'Could not save';
      const outcomeUnknown = finalize && (!(err instanceof ApiError) || err.status >= 500);
      setError(outcomeUnknown ? 'Approval was not confirmed. Retry this same review to check the result without issuing a duplicate.' : message);
    } finally {
      setBusy(false);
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

  function validatePendingFields() {
    setError('');
    if (items.some(({ medicineName, ...item }) => !medicineName.trim() && Object.values(item).some((value) => value?.trim()))) {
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

  if (!data && !error) return <p className="text-sm text-slate-500">Opening the chart…</p>;
  if (!data) return <Banner>{error}</Banner>;

  const doctorOwnsVisit = user?.role === 'DOCTOR' && data.visit.doctor?.id === user.id;
  const clinical = doctorOwnsVisit && (data.visit.queue?.status === 'IN_CONSULTATION' || data.visit.consultation?.status === 'FINALIZED');
  const queue = data.visit.queue;
  const canStart = user?.role === 'DOCTOR' && (!data.visit.doctor || doctorOwnsVisit)
    && queue && ['WAITING', 'REGISTERED', 'CALLED'].includes(queue.status);
  const locked = data.visit.consultation?.status === 'FINALIZED' && !correcting;
  const latestApproved = data.visit.prescriptions.find((item) => item.status === 'APPROVED');
  const patient = data.visit.patient;

  return (
    <div className="mx-auto grid max-w-6xl gap-5 xl:grid-cols-[340px_1fr]">
      <div className="space-y-4">
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{patient.patientCode}</div>
          <h2 className="font-serif text-3xl leading-tight">{patient.fullName}</h2>
          <p className="text-sm text-slate-500">{patientLine(patient)}</p>
          {patient.allergies && <p className="mt-2 text-sm text-rose-800">Allergies: {patient.allergies}</p>}
          {patient.medicalHistory && data.access === 'clinical' && <p className="mt-2 text-sm">{patient.medicalHistory}</p>}
          <Link className="mt-2 inline-block text-sm text-teal underline" to={`/patients/${patient.id}`}>Full profile</Link>
        </Card>
        <Card className="p-4">
          <h3 className="font-serif text-xl">This visit</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {data.visit.vitals.map((vital) => (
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
                  setData(await api<VisitPayload>(`/api/visits/${id}`));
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
        {data.visit.alerts.map((alert) => (
          <Banner key={alert.id} tone={alert.severity === 'HIGH' ? 'error' : 'info'}>
            {alert.message}
            {clinical && alert.state !== 'RESOLVED' && (
              <button
                className="ml-2 underline"
                onClick={async () => {
                  await api(`/api/alerts/${alert.id}/acknowledge`, { method: 'POST' });
                  const fresh = await api<VisitPayload>(`/api/visits/${id}`);
                  setData(fresh);
                }}
              >
                Acknowledge
              </button>
            )}
          </Banner>
        ))}
        <Card className="p-4">
          <h3 className="font-serif text-xl">Earlier visits</h3>
          <ul className="mt-2 space-y-3">
            {data.history.map((visit) => (
              <li key={visit.id} className="border-t border-line pt-3 text-sm first:border-0 first:pt-0">
                <div className="font-medium">{formatWhen(visit.createdAt)}</div>
                <div>{visit.chiefComplaint}</div>
                {visit.diagnosis && <div className="text-slate-600">{visit.diagnosis}</div>}
                {visit.vitals && <div className="text-xs text-slate-500">{vitalSummary(visit.vitals)}</div>}
                {visit.prescriptions[0]?.items?.map((item, index) => (
                  <div key={index} className="text-xs text-slate-600">
                    {item.medicineName} {item.strength} {item.frequency}
                  </div>
                ))}
                {visit.prescriptions.map((prescription) => (
                  <a key={prescription.id} className="mr-2 inline-block text-xs text-teal underline" href={`/api/prescriptions/${prescription.id}/pdf`} target="_blank" rel="noreferrer">
                    Print v{prescription.version}
                  </a>
                ))}
              </li>
            ))}
            {data.history.length === 0 && <li className="text-sm text-slate-500">No earlier visits.</li>}
          </ul>
        </Card>
      </div>

      <Card className="p-5" onChangeCapture={(event) => {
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
                <h2 className="font-serif text-3xl">Consultation</h2>
                <p className="text-sm text-slate-500">{formatWhen(data.visit.createdAt)} · {data.visit.doctor?.name ?? user?.name}</p>
              </div>
              {data.visit.consultation && <Badge value={data.visit.consultation.status}>{data.visit.consultation.status}</Badge>}
            </div>
            {notice && <Banner tone="info">{notice}</Banner>}
            {error && <Banner>{error}</Banner>}
            {dirty && <p role="status" className="text-sm text-slate-600">{busy ? 'Saving changes…' : 'Unsaved changes in this tab'}</p>}
            {canStart && queue && <Button disabled={busy} onClick={() => void startVisit(queue.id)}>Start consultation</Button>}
            {locked && (
              <Banner tone="info">
                This record is finalized. Corrections keep the original and require a reason.
                {clinical && <Button className="ml-3" variant="secondary" onClick={() => setCorrecting(true)}>Correct record</Button>}
              </Banner>
            )}
            <Field label="Chief complaint">
              <TextInput value={complaint} disabled={locked || !clinical} onChange={(event) => setComplaint(event.target.value)} />
            </Field>
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Symptoms">
                <TextArea value={symptoms} disabled={locked || !clinical} onChange={(event) => setSymptoms(event.target.value)} />
              </Field>
              <Field label="Examination">
                <TextArea value={examination} disabled={locked || !clinical} onChange={(event) => setExamination(event.target.value)} />
              </Field>
            </div>
            {clinical && !locked && (
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Add symptom from suggestions">
                  <TextInput list="symptom-suggestions" value={symptomChoice} onChange={(event) => setSymptomChoice(event.target.value)} onKeyDown={(event) => {
                    if (event.key === 'Enter' && symptomChoice.trim()) {
                      event.preventDefault();
                      setSymptoms([symptoms.trim(), symptomChoice.trim()].filter(Boolean).join(', '));
                      setDirty(true);
                      setSymptomChoice('');
                    }
                  }} />
                </Field>
                <Button variant="secondary" disabled={!symptomChoice.trim()} onClick={() => {
                  setSymptoms([symptoms.trim(), symptomChoice.trim()].filter(Boolean).join(', '));
                  setDirty(true);
                  setSymptomChoice('');
                }}>Add symptom</Button>
              </div>
            )}
            <Field label="Symptom duration">
              <TextInput list="symptom-duration" placeholder="e.g. 3 days" value={symptomDuration} disabled={locked || !clinical} onChange={(event) => setSymptomDuration(event.target.value)} />
            </Field>
            <Field label="Diagnosis">
              <TextInput list="diagnosis-suggestions" value={diagnosis} disabled={locked || !clinical} onChange={(event) => setDiagnosis(event.target.value)} />
            </Field>
            <Field label="Clinical notes">
              <TextArea value={clinicalNotes} disabled={locked || !clinical} onChange={(event) => setClinicalNotes(event.target.value)} />
            </Field>
            <Field label="Treatment plan">
              <TextArea value={treatmentPlan} disabled={locked || !clinical} onChange={(event) => setTreatmentPlan(event.target.value)} />
            </Field>

            <div>
              <div className="mb-2 font-serif text-2xl">Prescription</div>
              {clinical && !locked && (
                <div className="mb-3">
                  <PrescriptionTemplates items={items} onApply={(template) => {
                    setItems(template.items);
                    setDirty(true);
                    if (template.advice && !prescriptionNotes.trim()) setPrescriptionNotes(template.advice);
                  }} />
                </div>
              )}
              <div className="space-y-3">
                {items.map((item, index) => (
                  <fieldset key={index} disabled={locked || !clinical} className="rounded-xl border border-line bg-white p-3">
                    <legend className="px-1 text-xs font-semibold text-slate-600">Medicine {index + 1}</legend>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      <Field label="Medicine name"><TextInput ref={(input) => { medicineInputs.current[index] = input; }} list="medicine-suggestions" value={item.medicineName} onChange={(event) => updateItem(index, 'medicineName', event.target.value)} /></Field>
                      <Field label="Formulation"><TextInput list="formulation-options" value={item.formulation ?? ''} onChange={(event) => updateItem(index, 'formulation', event.target.value)} /></Field>
                      <Field label="Strength"><TextInput value={item.strength ?? ''} onChange={(event) => updateItem(index, 'strength', event.target.value)} /></Field>
                      <Field label="Dose"><TextInput value={item.dosage ?? ''} onChange={(event) => updateItem(index, 'dosage', event.target.value)} /></Field>
                      <Field label="Frequency"><TextInput list="frequency-options" value={item.frequency ?? ''} onChange={(event) => updateItem(index, 'frequency', event.target.value)} /></Field>
                      <Field label="Meal timing"><Select value={item.mealTiming ?? ''} onChange={(event) => updateItem(index, 'mealTiming', event.target.value)}>
                        <option value="">Not specified</option>
                        {Object.entries(timingLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </Select></Field>
                      <Field label="Duration"><TextInput list="treatment-duration" value={item.duration ?? ''} onChange={(event) => updateItem(index, 'duration', event.target.value)} /></Field>
                      <Field label="Route"><TextInput value={item.route ?? ''} onChange={(event) => updateItem(index, 'route', event.target.value)} /></Field>
                      <Field label="Quantity"><TextInput value={item.quantity ?? ''} onChange={(event) => updateItem(index, 'quantity', event.target.value)} /></Field>
                    </div>
                    <div className="mt-2"><Field label="Medicine instructions">
                      <TextInput value={item.instructions ?? ''} onChange={(event) => updateItem(index, 'instructions', event.target.value)} onKeyDown={(event) => {
                        if (event.key === 'Enter' && index === items.length - 1 && item.medicineName.trim() && items.length < 30) {
                          event.preventDefault();
                          addMedicine();
                        }
                      }} />
                    </Field></div>
                    {clinical && !locked && items.length > 1 && (
                      <button className="mt-2 text-xs text-rose-800" onClick={() => {
                        setItems(items.filter((_, itemIndex) => itemIndex !== index));
                        setDirty(true);
                      }}>
                        Remove medicine
                      </button>
                    )}
                  </fieldset>
                ))}
              </div>
              {clinical && !locked && (
                <Button className="mt-3" variant="secondary" disabled={items.length >= 30} onClick={addMedicine}>
                  Add medicine
                </Button>
              )}
              <div className="mt-3">
                <Field label="Prescription instructions">
                  <TextArea value={prescriptionNotes} disabled={locked || !clinical} onChange={(event) => setPrescriptionNotes(event.target.value)} />
                </Field>
              </div>
            </div>

            <div>
              <div className="font-serif text-2xl">Tests and follow-up</div>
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
                <div className="mt-2 flex gap-2">
                  <TextInput ref={addTestInput} list="test-suggestions" aria-label="Laboratory test" placeholder="Find a laboratory test" value={testName} onChange={(event) => setTestName(event.target.value)} onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addTest();
                    }
                  }} />
                  <Button
                    variant="secondary"
                    disabled={labTests.length >= 20}
                    onClick={addTest}
                  >
                    Add test
                  </Button>
                </div>
              )}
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
            </div>

            {correcting && (
              <Field label="Reason for the correction">
                <TextInput value={reason} onChange={(event) => setReason(event.target.value)} placeholder="What was wrong, and what changed" />
              </Field>
            )}

            {clinical && (
              <div className="flex flex-wrap gap-2">
                {!locked && data.visit.consultation?.status !== 'FINALIZED' && (
                  <Button variant="secondary" disabled={busy} onClick={() => void save(false)}>Save draft</Button>
                )}
                {!locked && (
                  <Button ref={reviewButton} disabled={busy || (correcting && reason.trim().length < 5)} onClick={openReview}>
                    {correcting ? 'Review correction' : 'Review prescription'}
                  </Button>
                )}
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
      <datalist id="medicine-suggestions">{suggestions('MEDICINE').map(({ label }) => <option key={label} value={label} />)}</datalist>
      <datalist id="symptom-suggestions">{suggestions('SYMPTOM').map(({ label }) => <option key={label} value={label} />)}</datalist>
      <datalist id="diagnosis-suggestions">{suggestions('DIAGNOSIS').map(({ label }) => <option key={label} value={label} />)}</datalist>
      <datalist id="test-suggestions">{suggestions('LAB_TEST').map(({ label }) => <option key={label} value={label} />)}</datalist>
      <datalist id="formulation-options">{['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Drops', 'Cream', 'Injection'].map((label) => <option key={label} value={label} />)}</datalist>
      <datalist id="frequency-options">{['Once daily', 'Twice daily', 'Three times daily', 'At bedtime', 'As needed'].map((label) => <option key={label} value={label} />)}</datalist>
      <datalist id="symptom-duration">{['Since today', '1 day', '2 days', '3 days', '1 week', '2 weeks', '1 month'].map((label) => <option key={label} value={label} />)}</datalist>
      <datalist id="treatment-duration">{['1 day', '3 days', '5 days', '7 days', '14 days', '30 days'].map((label) => <option key={label} value={label} />)}</datalist>
      {reviewing && <Modal title="Review prescription" onClose={closeReview}>
        <div className="max-h-[65vh] space-y-3 overflow-auto text-sm">
          <h3 className="font-semibold" tabIndex={-1} ref={reviewHeading}>{patient.fullName} · {patient.patientCode}</h3>
          {error && <Banner>{error}</Banner>}
          {diagnosis.trim() && <p>Diagnosis: {diagnosis}</p>}
          {items.some((item) => item.medicineName.trim()) ? <ol className="list-decimal space-y-2 pl-5">
            {items.filter((item) => item.medicineName.trim()).map((item, index) => (
              <li key={index}>
                <p className="font-semibold">{[item.medicineName, item.strength, item.formulation].filter(Boolean).join(' · ')}</p>
                <p>{[item.dosage, item.frequency, item.mealTiming && timingLabels[item.mealTiming], item.duration, item.route, item.quantity].filter(Boolean).join(' · ')}</p>
                {item.instructions && <p>{item.instructions}</p>}
              </li>
            ))}
          </ol> : <p>No medicines prescribed.</p>}
          {prescriptionNotes && <p>Patient advice: {prescriptionNotes}</p>}
          {(data.visit.labOrders.length > 0 || labTests.length > 0) && <p>Tests: {[...data.visit.labOrders.map((order) => order.testName), ...labTests].join(', ')}</p>}
          <p>{followUpDate ? `Follow-up: ${followUpDate}${followUpInstructions ? ` · ${followUpInstructions}` : ''}` : 'No follow-up scheduled.'}</p>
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
    setItems((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: fieldValue } : item)));
  }
}
