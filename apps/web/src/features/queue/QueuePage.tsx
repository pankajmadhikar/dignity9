import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
import { useServerQuery } from '@/hooks/use-server-query';
import { useRealtime } from './realtime';
import { formatDay, formatMobile, patientLine, statusLabel, todayYmd, tokenLabel, vitalSummary, waitLabel } from '@/lib/format';
import type { Patient, QueueEntry } from '@/types';
import { PatientForm } from '@/components/forms/PatientForm';
import { Badge, Banner, Button, Card, Field, Modal, TextArea, TextInput } from '@/components/ui';

type VitalsForm = {
  systolic: string;
  diastolic: string;
  pulse: string;
  spo2: string;
  temperatureF: string;
  glucose: string;
  weightKg: string;
  heightCm: string;
  source: 'STAFF' | 'PATIENT';
};

const blankVitals: VitalsForm = {
  systolic: '',
  diastolic: '',
  pulse: '',
  spo2: '',
  temperatureF: '',
  glucose: '',
  weightKg: '',
  heightCm: '',
  source: 'STAFF',
};

export function QueuePage() {
  const { user } = useAuth();
  const { online, connected } = useRealtime();
  const queryClient = useQueryClient();
  const [visitDate, setVisitDate] = useState(todayYmd);
  const [datePinned, setDatePinned] = useState(false);
  const queueQuery = useServerQuery<{ entries: QueueEntry[]; date: string }>(['queue', visitDate], `/api/queue?date=${visitDate}`);
  const entries = queueQuery.data?.entries ?? [];
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Patient[]>([]);
  const [searched, setSearched] = useState('');
  const [searchError, setSearchError] = useState('');
  const [resultIndex, setResultIndex] = useState(-1);
  const [selected, setSelected] = useState<Patient | null>(null);
  const [complaint, setComplaint] = useState('');
  const [vitals, setVitals] = useState<VitalsForm>(blankVitals);
  const [emergency, setEmergency] = useState(false);
  const [reason, setReason] = useState('');
  const [registering, setRegistering] = useState(false);
  const [registrationPending, setRegistrationPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [action, setAction] = useState<{ entry: QueueEntry; kind: string } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [repeat, setRepeat] = useState<QueueEntry | null>(null);
  const [repeatValues, setRepeatValues] = useState<VitalsForm>(blankVitals);
  const [repeatError, setRepeatError] = useState('');
  const queueStale = !online || queueQuery.isError || !queueQuery.data;

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (!datePinned) setVisitDate(todayYmd());
    }, 30000);
    return () => window.clearInterval(timer);
  }, [datePinned]);

  function chooseVisitDate(value: string) {
    const today = todayYmd();
    setVisitDate(value || today);
    setDatePinned(Boolean(value) && value !== today);
  }

  function useToday() {
    setVisitDate(todayYmd());
    setDatePinned(false);
  }

  useEffect(() => {
    const request = new AbortController();
    const handle = window.setTimeout(() => {
      if (query.trim().length < 2) {
        setResults([]);
        setSearched('');
        return;
      }
      const current = query.trim();
      api<{ patients: Patient[] }>(`/api/patients?q=${encodeURIComponent(current)}`, { signal: request.signal })
        .then((data) => {
          if (request.signal.aborted) return;
          setResults(data.patients);
          setSearched(current);
          setResultIndex(-1);
        })
        .catch(() => {
          if (request.signal.aborted) return;
          setResults([]);
          setSearched(current);
          setSearchError('Could not look up patients. Check the connection and try searching again.');
        });
    }, 200);
    return () => {
      window.clearTimeout(handle);
      request.abort();
    };
  }, [query]);

  function selectPatient(patient: Patient | null) {
    setSelected(patient);
    setComplaint('');
    setVitals(blankVitals);
    setEmergency(false);
    setReason('');
    setError('');
  }

  const canChooseResult = !selected && searched === query.trim() && results.length > 0;
  const open = entries.filter((entry) => !['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(entry.status));
  const done = entries.filter((entry) => ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(entry.status));

  async function addToQueue() {
    if (!selected || busy || !online || complaint.trim().length < 3) return;
    setBusy(true);
    setError('');
    try {
      const { entry } = await api<{ entry: QueueEntry }>('/api/queue', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selected.id,
          chiefComplaint: complaint,
          visitDate,
          priority: emergency ? 'EMERGENCY' : 'NORMAL',
          priorityReason: emergency ? reason : null,
          vitals: readings(vitals),
        }),
      });
      selectPatient(null);
      setQuery('');
      setNotice(`${selected.fullName} checked in · ${tokenLabel(entry.tokenNumber)} · ${formatDay(visitDate)}`);
      await queryClient.invalidateQueries({ queryKey: ['queue'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the patient');
    } finally {
      setBusy(false);
    }
  }

  async function runAction() {
    if (!action || busy || queueStale || actionReason.trim().length < 3) return;
    setBusy(true);
    setError('');
    const path = `/api/queue/${action.entry.id}`;
    const change = { reason: actionReason, expectedUpdatedAt: action.entry.updatedAt };
    try {
      if (action.kind === 'up' || action.kind === 'down') {
        await api(`${path}/reorder`, {
          method: 'POST',
          body: JSON.stringify({ ...change, direction: action.kind }),
        });
      } else if (action.kind === 'emergency') {
        await api(path, {
          method: 'PATCH',
          body: JSON.stringify({ ...change, priority: 'EMERGENCY', priorityReason: actionReason }),
        });
      } else {
        await api(path, {
          method: 'PATCH',
          body: JSON.stringify({ ...change, status: action.kind }),
        });
      }
      setAction(null);
      setActionReason('');
      await queryClient.invalidateQueries({ queryKey: ['queue'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the queue');
      if (err instanceof ApiError && err.status === 409) setAction(null);
      await queueQuery.refetch();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(17rem,0.65fr)_minmax(0,1fr)]">
      <Card className="min-w-0 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl">Desk</h2>
            <p className="text-sm text-slate-500">{datePinned ? formatDay(visitDate) : `Today, ${formatDay(todayYmd())}`}</p>
          </div>
          <Button variant="secondary" disabled={busy || (registering && registrationPending)} onClick={() => {
            selectPatient(null);
            setRegistering((value) => !value);
          }}>
            {registering ? 'Find patient' : 'New patient'}
          </Button>
        </div>
        <div className="mt-3 flex items-end gap-2">
          <Field label="Visit date">
            <TextInput type="date" value={visitDate} onChange={(event) => chooseVisitDate(event.target.value)} />
          </Field>
          <Button type="button" variant={datePinned ? 'secondary' : 'primary'} onClick={useToday}>
            Today
          </Button>
        </div>
        {registering ? (
          <div className="mt-4">
            <PatientForm
              canEditHistory={user?.role === 'DOCTOR' || user?.role === 'ADMIN'}
              initial={/^\+?[\d ()-]+$/.test(query) ? { mobile: query } : { fullName: query }}
              onPendingChange={setRegistrationPending}
              onCancel={() => { setRegistering(false); setRegistrationPending(false); }}
              onSaved={(patient) => {
                setNotice(`${patient.fullName} registered · ${patient.patientCode}`);
                selectPatient(patient);
                setRegistering(false);
                setQuery('');
              }}
            />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <TextInput
              autoFocus
              disabled={busy}
              aria-label="Find a patient"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={canChooseResult}
              aria-controls={canChooseResult ? 'desk-patient-results' : undefined}
              aria-activedescendant={canChooseResult && resultIndex >= 0 ? `desk-patient-${resultIndex}` : undefined}
              placeholder="Name, mobile, or patient ID"
              maxLength={120}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setResults([]);
                setSearched('');
                setSearchError('');
                setResultIndex(-1);
                selectPatient(null);
              }}
              onKeyDown={(event) => {
                if (!canChooseResult) return;
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  const next = event.key === 'ArrowDown'
                    ? Math.min(resultIndex + 1, results.length - 1)
                    : Math.max(resultIndex - 1, 0);
                  setResultIndex(next);
                  document.getElementById(`desk-patient-${next}`)?.scrollIntoView({ block: 'nearest' });
                }
                if (event.key === 'Enter' && resultIndex >= 0) {
                  event.preventDefault();
                  selectPatient(results[resultIndex]);
                }
                if (event.key === 'Escape') {
                  setSearched('');
                  setResultIndex(-1);
                }
              }}
            />
            {canChooseResult && (
              <ul id="desk-patient-results" role="listbox" aria-label="Matching patients" className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-white">
                {results.map((patient, index) => (
                  <li key={patient.id} role="presentation">
                    <button id={`desk-patient-${index}`} role="option" aria-selected={index === resultIndex} tabIndex={-1}
                      className={`block w-full px-3 py-2 text-left hover:bg-teal-soft ${index === resultIndex ? 'bg-teal-soft' : ''}`}
                      onClick={() => selectPatient(patient)}>
                      <div className="font-medium">{patient.fullName}</div>
                      <div className="text-xs text-slate-500">
                        {patient.patientCode} · {formatMobile(patient.mobile)} · {patientLine(patient)}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!selected && searched === query.trim() && searchError && <Banner>{searchError}</Banner>}
            {!selected && !searchError && query.trim().length >= 2 && searched !== query.trim() && <p role="status" className="text-sm text-slate-500">Looking up patients…</p>}
            {!selected && searched === query.trim() && query.trim().length >= 2 && results.length === 0 && !searchError && (
              <p className="text-sm text-slate-500">No matching record. Register a new patient instead of guessing.</p>
            )}
            {selected && (
              <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void addToQueue(); }}>
                <div className="rounded-xl bg-teal-soft px-3 py-2">
                  <div className="font-medium">{selected.fullName}</div>
                  <div className="text-xs text-teal-dark">
                    {selected.patientCode} · {formatMobile(selected.mobile)} · {patientLine(selected)}
                  </div>
                  {selected.allergies && <div className="mt-1 text-xs text-rose-800">Allergies: {selected.allergies}</div>}
                  <Link className="mt-1 inline-block text-xs underline" to={`/patients/${selected.id}`}>
                    Open profile
                  </Link>
                </div>
                <Field label="Reason for visit">
                  <TextArea value={complaint} maxLength={500} onChange={(event) => setComplaint(event.target.value)} placeholder="Reason reported at check-in" />
                </Field>
                <VitalInputs values={vitals} onChange={setVitals} />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={emergency} onChange={(event) => setEmergency(event.target.checked)} />
                  Emergency priority
                </label>
                {emergency && (
                  <Field label="Why this is an emergency">
                    <TextInput required maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} />
                  </Field>
                )}
                <div className="flex gap-2">
                  <Button disabled={busy || !online || complaint.trim().length < 3}>
                    {datePinned ? 'Add for this date' : 'Add for today'}
                  </Button>
                  <Button type="button" variant="ghost" disabled={busy} onClick={() => selectPatient(null)}>
                    Clear
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
        {error && <div className="mt-3"><Banner>{error}</Banner></div>}
        {notice && <div className="mt-3"><Banner tone="info">{notice}</Banner></div>}
      </Card>

      <div className="space-y-3">
        {queueQuery.isPending && <p role="status">Loading queue…</p>}
        {(!online || queueQuery.isError) && <Banner>Queue data may be out of date. Changes resume after reconnection and a successful refresh.</Banner>}
        {online && !connected && <p role="status" className="text-sm text-slate-600">Live connection unavailable. Checking the queue periodically.</p>}
        <div className="flex items-end justify-between">
          <div>
            <h2 className="font-serif text-2xl">{datePinned ? 'Selected day' : 'Today’s list'}</h2>
            <p className="text-sm text-slate-500">{formatDay(visitDate)}</p>
          </div>
          {user?.role === 'DOCTOR' && (
            <Button
              disabled={datePinned || queueStale || busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  const result = await api<{ entry: QueueEntry }>('/api/queue/call-next', { method: 'POST' });
                  navigate(`/consult/${result.entry.visit.id}`);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'No patient to call');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Call next
            </Button>
          )}
        </div>
        {queueQuery.isSuccess && open.length === 0 && <Card className="p-6 text-sm text-slate-500">No open visits for this date.</Card>}
         {open.length > 0 && <div className="worklist">{open.map((entry, index) => (
          <QueueRow
            key={entry.id}
            entry={entry}
            now={now}
            position={index + 1}
            canManage={!queueStale && !busy}
            isDoctor={user?.role === 'DOCTOR'}
            onAction={(kind) => {
              setAction({ entry, kind });
              setActionReason('');
            }}
            onVitals={!queueStale && !busy && !datePinned && user?.role !== 'DOCTOR' && ['REGISTERED', 'WAITING', 'CALLED'].includes(entry.status) ? () => {
              setRepeat(entry);
              setRepeatValues(blankVitals);
              setRepeatError('');
            } : undefined}
          />
         ))}</div>}
         {done.length > 0 && <h3 className="pt-2 text-base">Closed visits</h3>}
         {done.length > 0 && <div className="worklist">{done.map((entry) => (
          <QueueRow key={entry.id} entry={entry} now={now} canManage={!queueStale && !busy} isDoctor={user?.role === 'DOCTOR'} onAction={(kind) => {
            setAction({ entry, kind });
            setActionReason('');
          }} />
         ))}</div>}
        {action && (
          <Modal title="Confirm queue change" onClose={() => { if (!busy) setAction(null); }}>
            <p className="mb-3 text-sm">{action.entry.visit.patient.fullName} · {tokenLabel(action.entry.tokenNumber)} · {statusLabel(action.entry.status)}</p>
            {error && <Banner>{error}</Banner>}
            <Field label="Reason for this queue change">
              <TextInput value={actionReason} onChange={(event) => setActionReason(event.target.value)} placeholder="At least a few words" />
            </Field>
            <div className="mt-3 flex gap-2">
              <Button disabled={busy || queueStale || actionReason.trim().length < 3} onClick={() => void runAction()}>
                Confirm {statusLabel(action.kind)}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setAction(null)}>
                Cancel
              </Button>
            </div>
          </Modal>
        )}
      </div>
      {repeat && <Modal title="Record another reading" onClose={() => { if (!busy) setRepeat(null); }}>
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          if (busy || queueStale) return;
          setBusy(true);
          setRepeatError('');
          try {
            await api(`/api/visits/${repeat.visit.id}/vitals`, {
              method: 'POST', body: JSON.stringify({ ...readings(repeatValues), patientId: repeat.visit.patient.id }),
            });
            setNotice(`New reading saved for ${repeat.visit.patient.fullName}. Previous readings retained.`);
            setRepeat(null);
            await Promise.all([queueQuery.refetch(), queryClient.invalidateQueries({ queryKey: ['patient', repeat.visit.patient.id] })]);
          } catch (err) {
            setRepeatError(err instanceof Error ? err.message : 'Could not save reading');
          } finally {
            setBusy(false);
          }
        }}>
          <p className="text-sm">{repeat.visit.patient.fullName} · {repeat.visit.patient.patientCode} · {tokenLabel(repeat.tokenNumber)}</p>
          <fieldset className="min-w-0 space-y-3" disabled={busy}>
            <VitalInputs values={repeatValues} onChange={setRepeatValues} />
            <Button disabled={queueStale}>Save new reading</Button>
          </fieldset>
          {repeatError && <Banner>{repeatError}</Banner>}
        </form>
      </Modal>}
    </div>
  );
}

const vitalFields = [
  ['systolic', 'BP systolic (mmHg)', 50, 260, 1], ['diastolic', 'BP diastolic (mmHg)', 30, 180, 1],
  ['pulse', 'Pulse (bpm)', 20, 250, 1], ['temperatureF', 'Temperature (°F)', 90, 110, 0.1],
  ['spo2', 'SpO₂ (%)', 50, 100, 0.1], ['glucose', 'Glucose (mg/dL)', 20, 800, 0.1],
  ['weightKg', 'Weight (kg)', 1, 400, 0.1], ['heightCm', 'Height (cm)', 30, 250, 0.1],
] as const;

function readings(values: VitalsForm) {
  return { source: values.source, ...Object.fromEntries(vitalFields.map(([key]) => [key, values[key] === '' ? null : Number(values[key])])) };
}

function VitalInputs({ values, onChange }: { values: VitalsForm; onChange: (values: VitalsForm) => void }) {
  const fields = vitalFields.map(([key, label, min, max, step]) => (
    <Field key={key} label={label}>
      <TextInput type="number" inputMode={step === 1 ? 'numeric' : 'decimal'} min={min} max={max} step={step === 1 ? step : 'any'}
        value={values[key]} onChange={(event) => onChange({ ...values, [key]: event.target.value })} />
    </Field>
  ));
  return <>
    <div className="grid grid-cols-2 gap-2">{fields.slice(0, 4)}</div>
    <details className="rounded-xl border border-line bg-white px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">More readings</summary>
      <div className="mt-3 grid grid-cols-2 gap-2">{fields.slice(4)}</div>
      <label className="mt-3 flex items-center gap-2">
        <input type="checkbox" checked={values.source === 'PATIENT'} onChange={(event) => onChange({ ...values, source: event.target.checked ? 'PATIENT' : 'STAFF' })} />
        Patient reported these readings
      </label>
    </details>
  </>;
}

function QueueActions({ entry, onAction }: { entry: QueueEntry; onAction: (kind: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Change
      </Button>
    );
  }
  return (
    <>
      {['REGISTERED', 'WAITING', 'CALLED'].includes(entry.status) && <>
        <Button variant="secondary" onClick={() => onAction('up')}>Up</Button>
        <Button variant="secondary" onClick={() => onAction('down')}>Down</Button>
      </>}
      {entry.priority !== 'EMERGENCY' && (
        <Button variant="danger" onClick={() => onAction('emergency')}>Emergency</Button>
      )}
      <Button variant="ghost" onClick={() => onAction('NO_SHOW')}>No-show</Button>
      <Button variant="ghost" onClick={() => onAction('CANCELLED')}>Cancel</Button>
      {entry.status !== 'WAITING' && (
        <Button variant="ghost" onClick={() => onAction('WAITING')}>Return</Button>
      )}
    </>
  );
}

function QueueRow({
  entry,
  now,
  canManage,
  isDoctor,
  onAction,
  position,
  onVitals,
}: {
  entry: QueueEntry;
  now: number;
  canManage: boolean;
  isDoctor: boolean;
  onAction: (kind: string) => void;
  position?: number;
  onVitals?: () => void;
}) {
  const active = !['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(entry.status);
  return (
    <article aria-label={`Queue entry for ${entry.visit.patient.fullName}`} className={`min-w-0 break-words p-3 sm:p-4 ${entry.priority === 'EMERGENCY' ? 'bg-rose-50' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <div className="grid h-10 min-w-10 shrink-0 place-items-center rounded-md border border-line bg-paper px-1 font-semibold tabular-nums text-ink">{tokenLabel(entry.tokenNumber)}</div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link className="font-medium hover:underline" to={isDoctor ? `/consult/${entry.visit.id}` : `/patients/${entry.visit.patient.id}`}>
                {entry.visit.patient.fullName}
              </Link>
              <Badge value={entry.status}>{statusLabel(entry.status)}</Badge>
              {entry.priority === 'EMERGENCY' && <Badge value="EMERGENCY">Emergency</Badge>}
            </div>
            <div className="text-xs text-slate-500">
              {entry.visit.patient.patientCode} · {patientLine(entry.visit.patient)} · {formatMobile(entry.visit.patient.mobile)}
            </div>
            <div className="mt-1 text-sm">{entry.visit.chiefComplaint}</div>
            <div className="text-xs text-slate-500">
              {position != null && <>Queue position {position} · </>}{vitalSummary(entry.visit.vitals[0])}
              {['REGISTERED', 'WAITING'].includes(entry.status) && ` · waiting ${waitLabel(entry.visit.createdAt, now)}`}
              {entry.visit.doctor ? ` · ${entry.visit.doctor.name}` : ''}
            </div>
            {entry.priorityReason && <div className="text-xs text-rose-800">{entry.priorityReason}</div>}
          </div>
        </div>
        {active && (
          <div className="flex flex-wrap gap-2">
            {isDoctor && (
              <Button asChild><Link to={`/consult/${entry.visit.id}`}>Open chart</Link></Button>
            )}
            {canManage && <QueueActions entry={entry} onAction={onAction} />}
            {onVitals && <Button variant="secondary" onClick={onVitals}>Record vitals</Button>}
          </div>
        )}
        {!active && canManage && entry.status !== 'COMPLETED' && (
          <Button variant="secondary" onClick={() => onAction('WAITING')}>Return to waiting</Button>
        )}
      </div>
    </article>
  );
}
