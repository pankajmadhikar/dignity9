import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useServerQuery } from '@/hooks/use-server-query';
import { formatDay, formatWhen, patientLine, statusLabel, tokenLabel, vitalSummary, waitLabel } from '@/lib/format';
import type { ClinicalAlert, FollowUp, LabReport, QueueEntry } from '@/types';
import { Badge, Banner, Button, Card } from '@/components/ui';

type Dashboard = {
  counts: Record<string, number>;
  active: QueueEntry | null;
  next: QueueEntry | null;
  waiting: QueueEntry[];
  completed: QueueEntry[];
  reportReviews: Array<LabReport & { patient: { id: string; fullName: string; patientCode: string }; labOrder: { testName: string } | null }>;
  followUps: FollowUp[];
  alerts: ClinicalAlert[];
};

export function DoctorPage() {
  const navigate = useNavigate();
  const dashboard = useServerQuery<Dashboard>(['dashboard'], '/api/dashboard');
  const data = dashboard.data;
  const [error, setError] = useState('');
  const [calling, setCalling] = useState(false);

  async function callNext() {
    if (calling || !data?.next || data.active) return;
    setError('');
    setCalling(true);
    try {
      const result = await api<{ entry: QueueEntry }>('/api/queue/call-next', { method: 'POST' });
      navigate(`/consult/${result.entry.visit.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No patient to call');
      void dashboard.refetch();
    } finally {
      setCalling(false);
    }
  }

  if (dashboard.isError && !data) return <div className="space-y-2">
    <Banner>{dashboard.error.message}</Banner>
    <Button variant="secondary" onClick={() => void dashboard.refetch()}>Retry loading queue</Button>
  </div>;
  if (!data) return <p role="status" className="text-sm text-slate-500">Loading today’s board…</p>;

  return (
    <div className="space-y-5">
      {error && <Banner>{error}</Banner>}
      {dashboard.isError && <Banner>Queue updates are unavailable. Showing the last loaded queue.</Banner>}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,0.45fr)]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-2xl">Queue</h2>
            <Button disabled={!data.next || Boolean(data.active) || calling || dashboard.isError} onClick={() => void callNext()}>{calling ? 'Calling…' : 'Call next'}</Button>
          </div>
          <p className="text-sm tabular-nums text-slate-600">Waiting: {data.counts.waiting} · In consultation: {data.counts.inConsultation} · Completed: {data.counts.completed}</p>
          {data.active && (
            <Card className="border-l-4 border-l-teal p-4">
              <div className="text-sm font-semibold text-teal-dark">Current patient</div>
              <div className="mt-1 font-serif text-2xl">{data.active.visit.patient.fullName}</div>
              <div className="text-sm">{data.active.visit.chiefComplaint}</div>
              <p className="text-sm">{tokenLabel(data.active.tokenNumber)} · {statusLabel(data.active.status)} · {patientLine(data.active.visit.patient)}</p>
              <Button asChild className="mt-3"><Link to={`/consult/${data.active.visit.id}`}>{data.active.status === 'CALLED' ? 'Open called patient' : 'Continue consultation'}</Link></Button>
            </Card>
          )}
          {data.waiting.length > 0 && <ul aria-label="Waiting patients" className="worklist">
          {data.waiting.map((entry) => (
            <li key={entry.id} className={data.next?.id === entry.id ? 'rounded-t-lg bg-teal-soft/60 p-4' : 'p-4'}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 break-words">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-line bg-white px-2 py-1 font-semibold tabular-nums">{tokenLabel(entry.tokenNumber)}</span>
                    <span className="font-medium">{entry.visit.patient.fullName}</span>
                    {entry.priority === 'EMERGENCY' && <Badge value="EMERGENCY">Emergency</Badge>}
                    {data.next?.id === entry.id && <Badge value="IN_CONSULTATION">Next patient</Badge>}
                  </div>
                  <div className="text-sm">{entry.visit.chiefComplaint}</div>
                  <div className="text-xs text-slate-500">
                    {patientLine(entry.visit.patient)} · {vitalSummary(entry.visit.vitals[0])}
                  </div>
                  <div className="text-xs text-slate-500">{entry.visit.patient.patientCode} · Waiting {waitLabel(entry.visit.createdAt)}</div>
                  {entry.priorityReason && <div className="text-xs text-rose-800">{entry.priorityReason}</div>}
                </div>
                <Button asChild variant="secondary"><Link to={`/consult/${entry.visit.id}`}>Open chart<span className="sr-only"> for {entry.visit.patient.fullName}</span></Link></Button>
              </div>
            </li>
          ))}
          </ul>}
          {data.waiting.length === 0 && <Card className="p-5 text-sm text-slate-500">No patients waiting for you.</Card>}
          <details className="rounded-xl border border-line bg-card p-4">
            <summary className="cursor-pointer font-medium">Your completed consultations</summary>
            <ul className="mt-2 space-y-2 text-sm">
              {data.completed.map((entry) => <li key={entry.id} className="flex flex-wrap gap-x-2">
                <Link className="text-teal underline" to={`/consult/${entry.visit.id}`}>{entry.visit.patient.fullName}</Link>
                {entry.completedAt && <span>{formatWhen(entry.completedAt)}</span>}
              </li>)}
              {!data.completed.length && <li>None completed today.</li>}
            </ul>
          </details>
        </div>
        <div className="worklist self-start">
          <section className="p-4">
            <h3 className="text-base">Measurement alerts</h3>
            <div className="mt-2 space-y-2">
              {data.alerts.map((alert) => (
                <Banner key={alert.id} tone={alert.severity === 'HIGH' ? 'error' : 'info'}>
                  <div className="font-medium">{alert.patient?.fullName}</div>
                  {alert.message}
                </Banner>
              ))}
              {data.alerts.length === 0 && <p className="text-sm text-slate-500">No open alerts.</p>}
            </div>
          </section>
          <section className="p-4">
            <h3 className="font-serif text-xl">Reports to review</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {data.reportReviews.map((report) => (
                <li key={report.id}>
                  <Link className="font-medium hover:underline" to={`/patients/${report.patient.id}`}>{report.patient.fullName}</Link>
                  <div className="text-slate-500">{report.labOrder?.testName ?? report.fileName}</div>
                </li>
              ))}
              {data.reportReviews.length === 0 && <li className="text-slate-500">None pending.</li>}
            </ul>
          </section>
          <section className="p-4">
            <h3 className="font-serif text-xl">Follow-ups due</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {data.followUps.map((task) => (
                <li key={task.id}>
                  <Link className="font-medium hover:underline" to={`/patients/${task.patient?.id}`}>{task.patient?.fullName}</Link>
                  <div className="text-slate-500">{formatDay(task.dueDate)} · {statusLabel(task.status)}</div>
                </li>
              ))}
              {data.followUps.length === 0 && <li className="text-slate-500">None due today.</li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
