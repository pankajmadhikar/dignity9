import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
import { useServerQuery } from '@/hooks/use-server-query';
import { formatDay, formatMobile, formatWhen, statusLabel, todayYmd } from '@/lib/format';
import type { FollowUp, LabReport } from '@/types';
import { Badge, Banner, Button, Card, Field, Modal, Select, TextInput } from '@/components/ui';

type Tasks = {
  today: string;
  followUps: Task[];
  reportReviews: Array<Pick<LabReport, 'id' | 'fileName' | 'reportedAt'> & { patient: { id: string; fullName: string; patientCode: string }; labOrder: { testName: string } | null }>;
  nextFollowUpAfter: string | null;
  nextReportAfter: string | null;
};

type Task = FollowUp & {
  updatedAt: string;
  reminderStatus: string | null;
  reminderHistory: Array<{ channel: string; status: string; updatedAt: string }>;
  patient?: NonNullable<FollowUp['patient']> & { consentSms: boolean; consentWhatsapp: boolean };
};

export function TasksPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [followUpPages, setFollowUpPages] = useState<string[]>([]);
  const [reportPages, setReportPages] = useState<string[]>([]);
  const [followUpView, setFollowUpView] = useState('open');
  const followUpAfter = followUpPages.at(-1);
  const reportAfter = reportPages.at(-1);
  const search = new URLSearchParams({ followUpView });
  if (followUpAfter) search.set('followUpAfter', followUpAfter);
  if (reportAfter) search.set('reportAfter', reportAfter);
  const tasksQuery = useServerQuery<Tasks>(['tasks', followUpView, followUpAfter, reportAfter], `/api/tasks?${search}`);
  const tasks = tasksQuery.data;
  const [dates, setDates] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState<Task | null>(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const today = tasks?.today ?? todayYmd();

  async function update(task: Task, status: string, followUpDate?: string, cancellationReason?: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: JSON.stringify({ status, followUpDate, reason: cancellationReason, expectedUpdatedAt: task.updatedAt }) });
      if (status === 'CANCELLED') setCancelling(null);
      setNotice(`Follow-up ${statusLabel(status).toLowerCase()}${followUpDate ? ` · ${formatDay(followUpDate)}` : ''}.`);
      if (tasks?.followUps.length === 1 && followUpPages.length) setFollowUpPages(followUpPages.slice(0, -1));
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the follow-up');
      void tasksQuery.refetch();
    } finally {
      setBusy(false);
    }
  }

  if (tasksQuery.isError) return <div className="space-y-2"><Banner>Could not load tasks.</Banner>
    <Button variant="secondary" onClick={() => void tasksQuery.refetch()}>Retry tasks</Button></div>;
  if (!tasks) return <p className="text-sm text-slate-500">Loading tasks…</p>;

  return (
    <div className="mx-auto grid max-w-6xl items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,0.5fr)]">
      <Card className="space-y-3 p-4 sm:p-5">
        <h2 className="font-serif text-2xl">Follow-ups</h2>
        <Field label="Follow-up list"><Select value={followUpView} onChange={(event) => {
          setFollowUpView(event.target.value);
          setFollowUpPages([]);
        }} disabled={busy}>
          <option value="open">All open</option><option value="overdue">Overdue</option>
          <option value="upcoming">Today and upcoming</option><option value="closed">Closed history</option>
        </Select></Field>
        {error && <Banner>{error}</Banner>}
        {notice && <Banner tone="info">{notice}</Banner>}
        <ul className="divide-y divide-line">
          {tasks.followUps.map((task) => (
            <li key={task.id} className="space-y-1 break-words py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link className="font-medium hover:underline" to={`/patients/${task.patient?.id}`}>{task.patient?.fullName}</Link>
                <Badge value={task.status}>{statusLabel(task.status)}</Badge>
              </div>
              <div className="text-sm text-slate-500">{formatDay(task.dueDate)} · {formatMobile(task.patient?.mobile)} · {task.doctor?.name}</div>
              {followUpView !== 'closed' && task.dueDate.slice(0, 10) < today && <p className="text-sm font-medium text-rose-800">Overdue</p>}
              <p className="text-sm">Consent: {[
                task.patient?.consentWhatsapp && 'WhatsApp', task.patient?.consentSms && 'SMS',
              ].filter(Boolean).join(', ') || 'No opted-in channel'} · Reminder: {task.reminderStatus ? statusLabel(task.reminderStatus) : 'No current status'}</p>
              {task.reminderHistory.length > 0 && <details className="text-sm">
                <summary className="cursor-pointer">Recent reminder attempts</summary>
                <ul>{task.reminderHistory.map((attempt, index) => <li key={index}>{formatWhen(attempt.updatedAt)} · {attempt.channel} · {statusLabel(attempt.status)}</li>)}</ul>
              </details>}
              {task.instructions && <p className="text-sm">{task.instructions}</p>}
              {followUpView !== 'closed' && <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => void update(task, 'COMPLETED')}>Done</Button>
                <Button variant="ghost" disabled={busy} onClick={() => void update(task, 'UNREACHABLE')}>Unreachable</Button>
                <Button variant="ghost" disabled={busy} onClick={() => void update(task, 'DECLINED')}>Declined</Button>
                <Button variant="ghost" disabled={busy} onClick={() => {
                  setError('');
                  setReason('');
                  setCancelling(task);
                }}>Cancel follow-up</Button>
                <TextInput aria-label={`Reschedule ${task.patient?.fullName ?? 'patient'}`} type="date" min={today} className="max-w-40" value={dates[task.id] ?? ''} onChange={(event) => setDates({ ...dates, [task.id]: event.target.value })} />
                <Button variant="secondary" disabled={busy || !dates[task.id] || dates[task.id] < today} onClick={() => void update(task, 'RESCHEDULED', dates[task.id])}>
                  Move to this date
                </Button>
              </div>}
            </li>
          ))}
          {tasks.followUps.length === 0 && <li className="text-sm text-slate-500">No follow-ups in this view.</li>}
        </ul>
        <div className="mt-3">
          <WorklistPager pages={followUpPages} next={tasks.nextFollowUpAfter} onChange={setFollowUpPages} label="follow-ups" />
        </div>
      </Card>
      <Card className="p-4 sm:p-5">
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
            void update(cancelling, 'CANCELLED', undefined, reason.trim());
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
