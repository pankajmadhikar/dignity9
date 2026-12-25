import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
import { formatWhen } from '@/lib/format';
import { Banner, Button, Card, Field, Select, TextInput } from '@/components/ui';
import { CatalogueEditor } from './CatalogueEditor';
import { PrescriptionTemplates } from '@/features/consultations/PrescriptionTemplates';

type Analytics = {
  visits: { today: number; week: number; month: number };
  patients: { newToday: number; returningToday: number };
  queue: { completed: number; noShow: number; cancelled: number; averageWaitMinutes: number | null };
  pendingReports: number;
  overdueFollowUps: number;
  notifications: { tracked: boolean; note: string };
};

type Staff = {
  id: string;
  name: string;
  email: string;
  role: string;
  specialty: string | null;
  registrationNo: string | null;
  isActive: boolean;
};

type Rule = {
  id: string;
  metric: string;
  operator: string;
  threshold: number;
  severity: 'INFO' | 'MEDIUM' | 'HIGH';
  label: string;
  isActive: boolean;
};

type Audit = { id: string; action: string; entityType: string; createdAt: string; userId: string | null };
const emptyAccount = { name: '', email: '', password: '', role: 'RECEPTIONIST', specialty: '', registrationNo: '' };

export function AdminPage() {
  const { user, clinic, refresh } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const analyticsQuery = useQuery({ queryKey: ['analytics'], queryFn: () => api<Analytics>('/api/analytics') });
  const rulesQuery = useQuery({ queryKey: ['alert-rules'], queryFn: () => api<{ rules: Rule[] }>('/api/alert-rules') });
  const staffQuery = useQuery({ queryKey: ['users'], queryFn: () => api<{ users: Staff[] }>('/api/users'), enabled: isAdmin });
  const logsQuery = useQuery({ queryKey: ['audit'], queryFn: () => api<{ logs: Audit[] }>('/api/audit'), enabled: isAdmin });
  const notificationsQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ notifications: Array<{ id: string; channel: string; status: string; template: string; createdAt: string; error: string | null; patient: { fullName: string } | null }> }>('/api/notifications'),
  });
  const analytics = analyticsQuery.data ?? null;
  const logs = logsQuery.data?.logs ?? [];
  const [staff, setStaff] = useState<Staff[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [error, setError] = useState('');
  const [staffError, setStaffError] = useState('');
  const [staffNotice, setStaffNotice] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
  const [clinicForm, setClinicForm] = useState({ name: '', address: '', phone: '', email: '', registrationNo: '' });
  const [account, setAccount] = useState(emptyAccount);

  async function saveStaff(member: Staff | null, values: object) {
    if (staffBusy) return;
    setStaffBusy(true);
    setStaffError('');
    setStaffNotice('');
    try {
      await api(member ? `/api/users/${member.id}` : '/api/users', {
        method: member ? 'PATCH' : 'POST', body: JSON.stringify(values),
      });
      setStaffNotice(member ? `Updated ${member.name}.` : 'Staff account created.');
      setEditingStaff(null);
      setAccount(emptyAccount);
      await staffQuery.refetch();
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not save the staff account');
    } finally {
      setStaffBusy(false);
    }
  }

  useEffect(() => {
    if (clinic) {
      setClinicForm({
        name: clinic.name ?? '',
        address: clinic.address ?? '',
        phone: clinic.phone ?? '',
        email: clinic.email ?? '',
        registrationNo: clinic.registrationNo ?? '',
      });
    }
  }, [clinic]);

  useEffect(() => {
    if (rulesQuery.data) setRules(rulesQuery.data.rules);
  }, [rulesQuery.data]);

  useEffect(() => {
    if (staffQuery.data) setStaff(staffQuery.data.users);
  }, [staffQuery.data]);

  useEffect(() => {
    if (analyticsQuery.error) setError(analyticsQuery.error.message);
  }, [analyticsQuery.error]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {error && <Banner>{error}</Banner>}
      <nav aria-label="Clinic configuration sections" className="section-links">
        {isAdmin && <a href="#clinic-staff">Staff</a>}
        <a href="#clinic-catalogue">Catalogue and templates</a>
        {isAdmin && <a href="#clinic-details">Clinic details</a>}
        <a href="#clinic-alerts">Measurement alerts</a>
        <a href="#clinic-reminders">Reminders</a>
        {isAdmin && <a href="#clinic-audit">Audit</a>}
      </nav>
      {analytics && <details className="rounded-lg border border-line bg-card p-4">
        <summary className="font-medium">Clinic activity summary</summary>
        <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3 sm:grid-cols-4">
          {[
            ['Visits today', analytics.visits.today],
            ['This week', analytics.visits.week],
            ['This month', analytics.visits.month],
            ['New / returning', `${analytics.patients.newToday} / ${analytics.patients.returningToday}`],
            ['Completed', analytics.queue.completed],
            ['No-show', analytics.queue.noShow],
            ['Avg wait', analytics.queue.averageWaitMinutes == null ? '—' : `${analytics.queue.averageWaitMinutes} min`],
            ['Unreviewed reports', analytics.pendingReports],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-sm text-slate-600">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-sm text-slate-600">{analytics.notifications.note} Overdue follow-ups: {analytics.overdueFollowUps}.</p>
      </details>}
      <Card id="clinic-reminders" className="p-4">
        <h2 className="font-serif text-2xl">Reminders</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {(notificationsQuery.data?.notifications ?? []).length === 0 && <li className="text-slate-500">No reminders have been processed yet.</li>}
          {notificationsQuery.data?.notifications.map((item) => (
            <li key={item.id} className="flex flex-wrap justify-between gap-2">
              <span>{item.patient?.fullName ?? 'Patient'} · {item.channel} · {item.template}</span>
              <span className="text-slate-500">{item.status}{item.error ? ` · ${item.error}` : ''}</span>
            </li>
          ))}
        </ul>
      </Card>
      {isAdmin && (
        <a className="inline-block text-sm text-teal underline" href="/api/analytics/export.csv">
          Download today’s queue CSV
        </a>
      )}

      {isAdmin && (
        <Card id="clinic-details" className="p-4 sm:p-5">
          <h2 className="font-serif text-2xl">Clinic</h2>
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              await api('/api/clinic', { method: 'PATCH', body: JSON.stringify(clinicForm) });
              await refresh();
            }}
          >
            <Field label="Name"><TextInput value={clinicForm.name} onChange={(event) => setClinicForm({ ...clinicForm, name: event.target.value })} /></Field>
            <Field label="Phone"><TextInput value={clinicForm.phone} onChange={(event) => setClinicForm({ ...clinicForm, phone: event.target.value })} /></Field>
            <Field label="Address"><TextInput value={clinicForm.address} onChange={(event) => setClinicForm({ ...clinicForm, address: event.target.value })} /></Field>
            <Field label="Email"><TextInput value={clinicForm.email} onChange={(event) => setClinicForm({ ...clinicForm, email: event.target.value })} /></Field>
            <Field label="Registration"><TextInput value={clinicForm.registrationNo} onChange={(event) => setClinicForm({ ...clinicForm, registrationNo: event.target.value })} /></Field>
            <div className="flex items-end"><Button>Save clinic</Button></div>
          </form>
        </Card>
      )}

      <Card id="clinic-alerts" className="p-4 sm:p-5">
        <h2 className="font-serif text-2xl">Measurement alerts</h2>
        <p className="text-sm text-slate-500">These flags mark a value outside the clinic’s range. They are not a diagnosis.</p>
        <ul className="mt-3 divide-y divide-line">
          {rules.filter((rule) => rule.isActive).map((rule) => (
            <li key={rule.id} className="grid items-center gap-2 py-3 sm:grid-cols-[1fr_64px_100px_80px]">
              <span className="text-sm">{rule.label}</span>
              <span className="text-xs uppercase text-slate-500">{rule.operator}</span>
              <TextInput
                type="number"
                aria-label={`${rule.label} threshold`}
                value={rule.threshold}
                onChange={(event) => setRules(rules.map((item) => (item.id === rule.id ? { ...item, threshold: Number(event.target.value) } : item)))}
              />
              <span className="text-xs">{rule.severity}</span>
            </li>
          ))}
        </ul>
        <Button
          className="mt-3"
          variant="secondary"
          onClick={async () => {
            const saved = await api<{ rules: Rule[] }>('/api/alert-rules', { method: 'PUT', body: JSON.stringify({ rules }) });
            setRules(saved.rules);
          }}
        >
          Save alert rules
        </Button>
      </Card>
      <div id="clinic-catalogue"><CatalogueEditor /></div>
      {isAdmin && <Card className="space-y-3 p-5">
        <h2 className="font-serif text-2xl">Clinic configuration</h2>
        <PrescriptionTemplates items={[]} occupied={0} />
        <p className="text-sm text-slate-600">Doctors author templates. Administrators can review or remove them from the clinic library.</p>
        <p className="text-sm text-slate-600">Registration uses standard fields: name, mobile and age or birth date are required. Contact details, history and messaging consent are optional.</p>
      </Card>}

      {isAdmin && (
        <Card id="clinic-staff" className="p-4 sm:p-5">
          <h2 className="font-serif text-2xl">Staff</h2>
          {staffQuery.isPending && <p role="status">Loading staff…</p>}
          {(staffQuery.isError || staffError) && <Banner>{staffError || staffQuery.error?.message}</Banner>}
          {staffNotice && <Banner tone="info">{staffNotice}</Banner>}
          {editingStaff && <p className="text-sm">Editing {editingStaff.name}</p>}
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              void saveStaff(editingStaff, {
                ...account, email: editingStaff ? undefined : account.email, password: account.password || undefined,
                specialty: account.specialty.trim() || null, registrationNo: account.registrationNo.trim() || null,
              });
            }}
          >
            <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2" disabled={staffBusy}>
            <Field label="Name"><TextInput value={account.name} onChange={(event) => setAccount({ ...account, name: event.target.value })} required /></Field>
            <Field label="Email"><TextInput type="email" value={account.email} readOnly={Boolean(editingStaff)} onChange={(event) => setAccount({ ...account, email: event.target.value })} required /></Field>
            <Field label={editingStaff ? 'Reset password (optional)' : 'Initial password'}><TextInput type="password" autoComplete="new-password" minLength={8} value={account.password} onChange={(event) => setAccount({ ...account, password: event.target.value })} required={!editingStaff} /></Field>
            <Field label="Role">
              <Select value={account.role} disabled={editingStaff?.id === user?.id} onChange={(event) => setAccount({ ...account, role: event.target.value })}>
                <option value="RECEPTIONIST">Receptionist</option>
                <option value="DOCTOR">Doctor</option>
                <option value="LAB">Laboratory</option>
                <option value="ADMIN">Administrator</option>
              </Select>
            </Field>
            <Field label="Specialty"><TextInput value={account.specialty} onChange={(event) => setAccount({ ...account, specialty: event.target.value })} /></Field>
            {account.role === 'DOCTOR' && <Field label="Doctor registration number"><TextInput value={account.registrationNo} onChange={(event) => setAccount({ ...account, registrationNo: event.target.value })} /></Field>}
            <div className="flex flex-wrap items-end gap-2"><Button>{staffBusy ? 'Saving…' : editingStaff ? 'Save staff changes' : 'Add staff'}</Button>
              {editingStaff && <Button type="button" variant="ghost" onClick={() => { setEditingStaff(null); setAccount(emptyAccount); }}>Cancel editing</Button>}
            </div>
            </fieldset>
          </form>
          <ul className="mt-4 divide-y divide-line">
            {staff.map((member) => (
              <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span>
                  <span className="font-medium">{member.name}</span>
                  <span className="block break-all text-slate-600">{member.role.toLowerCase()} · {member.email} {member.isActive ? '' : '· inactive'}</span>
                </span>
                <div className="flex flex-wrap gap-1">
                  <Button variant="secondary" disabled={staffBusy} aria-label={`Edit ${member.name}`} onClick={() => {
                    setEditingStaff(member);
                    setStaffError('');
                    setStaffNotice('');
                    setAccount({ name: member.name, email: member.email, role: member.role, specialty: member.specialty ?? '',
                      registrationNo: member.registrationNo ?? '', password: '' });
                  }}>Edit</Button>
                  {member.id !== user?.id && (
                  <Button
                    variant="ghost"
                    disabled={staffBusy || Boolean(editingStaff)}
                    onClick={() => void saveStaff(member, { isActive: !member.isActive })}
                  >
                    {member.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {isAdmin && (
        <Card id="clinic-audit" className="p-4 sm:p-5">
          <h2 className="font-serif text-2xl">Audit</h2>
          <ul className="mt-3 max-h-80 space-y-1 overflow-auto text-sm">
            {logs.map((log) => (
              <li key={log.id} className="flex justify-between gap-3 border-b border-line py-1">
                <span>{log.action} · {log.entityType}</span>
                <span className="text-slate-500">{formatWhen(log.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
