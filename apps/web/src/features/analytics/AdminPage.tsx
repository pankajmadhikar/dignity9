import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
import { formatWhen } from '@/lib/format';
import { Banner, Button, Card, Field, Select, TextInput } from '@/components/ui';
import { CatalogueEditor } from './CatalogueEditor';
import { PrescriptionTemplates } from '@/features/consultations/PrescriptionTemplates';
import type { ClinicInfo } from '@/types';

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
  prescriptionPhone: string | null;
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
const emptyAccount = { name: '', email: '', password: '', role: 'RECEPTIONIST', specialty: '', registrationNo: '', prescriptionPhone: '' };
const clinicFields = [
  { key: 'name', label: 'Name', maxLength: 160 },
  { key: 'phone', label: 'Phone', maxLength: 40 },
  { key: 'address', label: 'Address', maxLength: 300 },
  { key: 'email', label: 'Email', maxLength: undefined },
  { key: 'registrationNo', label: 'Registration', maxLength: 80 },
] as const;
type ClinicForm = Record<(typeof clinicFields)[number]['key'], string>;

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
  const [savedClinic, setSavedClinic] = useState<ClinicInfo | null>(null);
  const [clinicDraft, setClinicDraft] = useState<ClinicForm | null>(null);
  const [clinicSaving, setClinicSaving] = useState(false);
  const [clinicNotice, setClinicNotice] = useState('');
  const [clinicError, setClinicError] = useState('');
  const [account, setAccount] = useState(emptyAccount);
  const currentClinic = savedClinic && savedClinic.id === clinic?.id ? savedClinic : clinic;
  const clinicForm = clinicDraft ?? {
    name: currentClinic?.name ?? '',
    phone: currentClinic?.phone ?? '',
    address: currentClinic?.address ?? '',
    email: currentClinic?.email ?? '',
    registrationNo: currentClinic?.registrationNo ?? '',
  };

  async function saveClinic() {
    if (clinicSaving || !currentClinic) return;
    setClinicSaving(true);
    setClinicNotice('');
    setClinicError('');
    try {
      const result = await api<{ clinic: ClinicInfo }>('/api/clinic', {
        method: 'PATCH', body: JSON.stringify(clinicForm),
      });
      setSavedClinic(result.clinic);
      setClinicDraft(null);
      setClinicNotice('Clinic details saved.');
      void refresh().catch(() => undefined);
    } catch (err) {
      setClinicError(err instanceof Error ? err.message : 'Could not save clinic details. Try again.');
    } finally {
      setClinicSaving(false);
    }
  }

  async function saveStaff(member: Staff | null, values: object) {
    if (staffBusy) return;
    setStaffBusy(true);
    setStaffError('');
    setStaffNotice('');
    try {
      await api(member ? `/api/users/${member.id}` : '/api/users', {
        method: member ? 'PATCH' : 'POST', body: JSON.stringify(values),
      });
      setStaffNotice(member ? `Updated ${member.name}.` : account.role === 'DOCTOR'
        ? 'Doctor account created. Share the sign-in email and initial password privately.'
        : 'Staff account created.');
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
          <h2 className="font-serif text-2xl">Clinic details</h2>
          <p className="mt-1 text-sm text-slate-600">Manage the one clinic linked to this workspace.</p>
          {currentClinic ? <>
            <section aria-label="Saved clinic details" className="mt-3 rounded-lg border border-line bg-paper p-3">
              <h3 className="font-semibold">Saved clinic details</h3>
              <dl className="mt-2 grid gap-3 text-sm sm:grid-cols-2">
                {clinicFields.map(({ key, label }) => (
                  <div key={key} className="min-w-0">
                    <dt className="text-slate-600">{label}</dt>
                    <dd className="break-words font-medium">{currentClinic[key] || 'Not set'}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <form aria-label="Edit clinic details" className="mt-4 space-y-3" onSubmit={(event) => {
              event.preventDefault();
              void saveClinic();
            }}>
              <fieldset disabled={clinicSaving} className="grid min-w-0 gap-3 sm:grid-cols-2">
                {clinicFields.map(({ key, label, maxLength }) => (
                  <Field key={key} label={label}>
                    <TextInput type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
                      value={clinicForm[key]} required={key === 'name'} minLength={key === 'name' ? 2 : undefined}
                      maxLength={maxLength} onChange={(event) => {
                        setClinicDraft({ ...clinicForm, [key]: event.target.value });
                        setClinicNotice('');
                        setClinicError('');
                      }} />
                  </Field>
                ))}
                <div className="flex items-end"><Button>{clinicSaving ? 'Saving clinic…' : 'Save clinic'}</Button></div>
              </fieldset>
              {clinicNotice && <Banner tone="info">{clinicNotice}</Banner>}
              {clinicError && <Banner>{clinicError}</Banner>}
            </form>
          </> : <p className="mt-3 text-sm text-slate-600">No clinic details are available for this account.</p>}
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
                prescriptionPhone: account.role === 'DOCTOR' ? account.prescriptionPhone.trim() || null : undefined,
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
            {account.role === 'DOCTOR' && <>
              <Field label="Doctor registration number"><TextInput maxLength={80} value={account.registrationNo} onChange={(event) => setAccount({ ...account, registrationNo: event.target.value })} required /></Field>
              <Field label="Work phone printed on prescriptions"><TextInput type="tel" maxLength={30} value={account.prescriptionPhone} onChange={(event) => setAccount({ ...account, prescriptionPhone: event.target.value })} /></Field>
              <p className="text-sm text-slate-600 sm:col-span-2">Enter the doctor’s name as it should print. The doctor adds their signature after signing in.</p>
            </>}
            <div className="flex flex-wrap items-end gap-2"><Button>{staffBusy ? 'Saving…' : editingStaff ? 'Save staff changes' : account.role === 'DOCTOR' ? 'Create doctor account' : 'Add staff'}</Button>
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
                      registrationNo: member.registrationNo ?? '', prescriptionPhone: member.prescriptionPhone ?? '', password: '' });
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
