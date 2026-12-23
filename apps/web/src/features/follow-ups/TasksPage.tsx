import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
import { useServerQuery } from '@/hooks/use-server-query';
import { formatDay, formatMobile, formatWhen, statusLabel, todayYmd } from '@/lib/format';
import type { FollowUp, LabReport } from '@/types';
import { Badge, Banner, Button, Card, Field, Modal, TextInput } from '@/components/ui';

type Tasks = {
  followUps: FollowUp[];
  reportReviews: Array<Pick<LabReport, 'id' | 'fileName' | 'reportedAt'> & { patient: { id: string; fullName: string; patientCode: string }; labOrder: { testName: string } | null }>;
  nextFollowUpAfter: string | null;
  nextReportAfter: string | null;
};

export function TasksPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [followUpPages, setFollowUpPages] = useState<string[]>([]);
  const [reportPages, setReportPages] = useState<string[]>([]);
  const followUpAfter = followUpPages.at(-1);
  const reportAfter = reportPages.at(-1);
  const search = new URLSearchParams();
  if (followUpAfter) search.set('followUpAfter', followUpAfter);
  if (reportAfter) search.set('reportAfter', reportAfter);
  const tasksQuery = useServerQuery<Tasks>(['tasks', followUpAfter, reportAfter], `/api/tasks?${search}`);
  const tasks = tasksQuery.data;
  const [dates, setDates] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState<FollowUp | null>(null);
  const [reason, setReason] = useState('');

  async function update(id: string, status: string, followUpDate?: string, cancellationReason?: string) {
    setBusy(true);
    setError('');
    try {
      await api(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status, followUpDate, reason: cancellationReason }) });
      if (status === 'CANCELLED') setCancelling(null);
      if (tasks?.followUps.length === 1 && followUpPages.length) setFollowUpPages(followUpPages.slice(0, -1));
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the follow-up');
    } finally {
      setBusy(false);
    }
  }

  if (tasksQuery.isError) return <p className="text-sm text-rose-800">Could not load tasks.</p>;
  if (!tasks) return <p className="text-sm text-slate-500">Loading tasks…</p>;

  return (
    <div className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="font-serif text-2xl">Follow-ups</h2>
        {error && <Banner>{error}</Banner>}
        <ul className="mt-3 space-y-4">
          {tasks.followUps.map((task) => (
            <li key={task.id} className="border-t border-line pt-3">
              <div className="flex items-center justify-between gap-2">
                <Link className="font-medium hover:underline" to={`/patients/${task.patient?.id}`}>{task.patient?.fullName}</Link>
                <Badge value={task.status}>{statusLabel(task.status)}</Badge>
              </div>
              <div className="text-sm text-slate-500">{formatDay(task.dueDate)} · {formatMobile(task.patient?.mobile)} · {task.doctor?.name}</div>
              {task.instructions && <p className="text-sm">{task.instructions}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => void update(task.id, 'COMPLETED')}>Done</Button>
                <Button variant="ghost" disabled={busy} onClick={() => void update(task.id, 'UNREACHABLE')}>Unreachable</Button>
                <Button variant="ghost" disabled={busy} onClick={() => void update(task.id, 'DECLINED')}>Declined</Button>
                <Button variant="ghost" disabled={busy} onClick={() => {
                  setError('');
                  setReason('');
                  setCancelling(task);
                }}>Cancel follow-up</Button>
                <TextInput aria-label={`Reschedule ${task.patient?.fullName ?? 'patient'}`} type="date" min={todayYmd()} className="max-w-40" value={dates[task.id] ?? ''} onChange={(event) => setDates({ ...dates, [task.id]: event.target.value })} />
                <Button variant="secondary" disabled={busy || !dates[task.id] || dates[task.id] < todayYmd()} onClick={() => void update(task.id, 'RESCHEDULED', dates[task.id])}>
                  Move to this date
                </Button>
              </div>
            </li>
          ))}
          {tasks.followUps.length === 0 && <li className="text-sm text-slate-500">No open follow-ups.</li>}
        </ul>
        <div className="mt-3">
          <WorklistPager pages={followUpPages} next={tasks.nextFollowUpAfter} onChange={setFollowUpPages} label="follow-ups" />
        </div>
      </Card>
      <Card className="p-5">
        <h2 className="font-serif text-2xl">Reports awaiting review</h2>
        <ul className="mt-3 space-y-3">
          {tasks.reportReviews.map((report) => (
            <li key={report.id} className="border-t border-line pt-3 text-sm">
              <Link className="font-medium hover:underline" to={`/patients/${report.patient.id}`}>{report.patient.fullName}</Link>
              <div className="text-slate-500">{report.labOrder?.testName ?? report.fileName} · {formatWhen(report.reportedAt)}</div>
              {user?.role !== 'RECEPTIONIST' && <a className="text-teal underline" href={`/api/lab-reports/${report.id}/file`} target="_blank" rel="noreferrer">Open file</a>}
            </li>
          ))}
          {tasks.reportReviews.length === 0 && <li className="text-sm text-slate-500">No reports waiting.</li>}
        </ul>
        <div className="mt-3">
          <WorklistPager pages={reportPages} next={tasks.nextReportAfter} onChange={setReportPages} label="report reviews" />
        </div>
      </Card>
      {cancelling && (
        <Modal title="Cancel follow-up" onClose={() => { if (!busy) setCancelling(null); }}>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault();
            void update(cancelling.id, 'CANCELLED', undefined, reason.trim());
          }}>
            <p className="text-sm">Cancel the follow-up for {cancelling.patient?.fullName} on {formatDay(cancelling.dueDate)}?</p>
            <Field label="Cancellation reason"><TextInput value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required /></Field>
            {error && <Banner>{error}</Banner>}
            <div className="flex gap-2">
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setCancelling(null)}>Keep follow-up</Button>
              <Button disabled={busy || !reason.trim()}>Confirm cancellation</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function WorklistPager({ pages, next, onChange, label }: {
  pages: string[];
  next: string | null;
  onChange: (pages: string[]) => void;
  label: string;
}) {
  if (!pages.length && !next) return null;
  return (
    <nav aria-label={`${label} pages`} className="flex items-center gap-2 text-sm">
      <Button variant="secondary" aria-label={`Previous ${label} page`} disabled={!pages.length} onClick={() => onChange(pages.slice(0, -1))}>Previous</Button>
      <span>Page {pages.length + 1}</span>
      <Button variant="secondary" aria-label={`Next ${label} page`} disabled={!next} onClick={() => { if (next) onChange([...pages, next]); }}>Next</Button>
    </nav>
  );
}
