import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Activity, ClipboardList, FlaskConical, LayoutDashboard, LogOut, Settings2, Users } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
import { DoctorProfileDialog } from '@/features/auth/DoctorProfileDialog';
import { useRealtime } from '@/features/queue/realtime';
import type { Role } from '@/types';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Field, Modal, TextInput } from '@/components/ui';
import { formatDay, todayYmd } from '@/lib/format';
import hospitalLogo from '../../../../api/src/assets/dignity9-hospital.png';

const links: Array<{ to: string; label: string; icon: typeof Users; roles: Role[] }> = [
  { to: '/doctor', label: 'Today', icon: LayoutDashboard, roles: ['DOCTOR'] },
  { to: '/queue', label: 'Queue', icon: Activity, roles: ['RECEPTIONIST', 'DOCTOR', 'ADMIN'] },
  { to: '/patients', label: 'Patients', icon: Users, roles: ['RECEPTIONIST', 'DOCTOR', 'ADMIN', 'LAB'] },
  { to: '/labs', label: 'Laboratory', icon: FlaskConical, roles: ['DOCTOR', 'LAB', 'ADMIN', 'RECEPTIONIST'] },
  { to: '/tasks', label: 'Tasks', icon: ClipboardList, roles: ['DOCTOR', 'RECEPTIONIST', 'ADMIN'] },
  { to: '/admin', label: 'Clinic', icon: Settings2, roles: ['ADMIN', 'DOCTOR'] },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, clinic, logout } = useAuth();
  const { connected, online } = useRealtime();
  const location = useLocation();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const visible = links.filter((link) => user && link.roles.includes(user.role));
  const title = location.pathname.startsWith('/consult')
    ? 'Consultation'
    : location.pathname.startsWith('/patients/')
      ? 'Patient'
      : visible.find((link) => location.pathname.startsWith(link.to))?.label ?? 'Dignity';

  return (
    <div className="min-h-screen bg-paper text-ink md:grid md:grid-cols-[11.5rem_minmax(0,1fr)]">
      <a href="#clinic-content" className="sr-only z-50 bg-card p-3 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <aside className="border-b border-line bg-card md:sticky md:top-0 md:h-dvh md:overflow-y-auto md:border-b-0 md:border-r">
        <div className="flex items-center justify-between gap-3 px-4 py-3 md:items-start md:py-5">
          <div className="min-w-0">
            <img src={hospitalLogo} alt="Dignity 9 Multispeciality Hospital" className="w-32 max-w-full" />
            <div className="truncate text-xs text-slate-600">{clinic?.name ?? 'Clinic workspace'}</div>
          </div>
          <div className="md:hidden">
            <AccountMenu onPassword={() => setPasswordOpen(true)} onLogout={logout} onProfile={user?.role === 'DOCTOR' ? () => setProfileOpen(true) : undefined} />
          </div>
        </div>
        <nav aria-label="Clinic navigation" className="grid grid-cols-3 gap-1 px-3 pb-3 md:grid-cols-1">
          {visible.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) =>
              `flex min-h-10 items-center justify-center gap-2 rounded-md px-2 text-center text-sm font-medium md:justify-start md:px-3 ${isActive ? 'bg-teal-soft text-teal-dark' : 'text-slate-600 hover:bg-paper hover:text-ink'}`
            }>
              <Icon size={16} aria-hidden="true" className="hidden shrink-0 md:block" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-line bg-card px-4 py-2 sm:px-6">
          <div className="min-w-0">
            <h1 className="text-lg leading-tight">{title}</h1>
            <p className="text-xs text-slate-600">{formatDay(todayYmd())}</p>
          </div>
          <div className="flex items-center gap-3">
            <div role="status" className={`rounded-md px-2 py-1 text-xs font-medium ${online && connected ? 'bg-teal-soft text-teal-dark' : 'bg-amber-100 text-amber-950'}`}>
              {online ? (connected ? 'Live queue' : 'Reconnecting') : 'Offline'}
            </div>
            <div className="hidden items-center gap-2 border-l border-line pl-3 text-sm md:flex">
              <span className="hidden max-w-44 truncate lg:inline">{user?.name}</span>
              <AccountMenu onPassword={() => setPasswordOpen(true)} onLogout={logout} onProfile={user?.role === 'DOCTOR' ? () => setProfileOpen(true) : undefined} />
            </div>
          </div>
        </header>
        {!online && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-950">
            The connection dropped. Open charts stay as you left them, and queue updates resume when the network returns.
          </div>
        )}
        <main id="clinic-content" tabIndex={-1} className="mx-auto min-w-0 max-w-[90rem] px-3 py-4 sm:px-6 sm:py-6">{children}</main>
      </div>
      {passwordOpen && <PasswordDialog onClose={() => setPasswordOpen(false)} />}
      {profileOpen && user?.role === 'DOCTOR' && <DoctorProfileDialog onClose={() => setProfileOpen(false)} />}
    </div>
  );
}

function AccountMenu({ onPassword, onLogout, onProfile }: { onPassword: () => void; onLogout: () => void | Promise<void>; onProfile?: () => void }) {
  return <DropdownMenu>
    <DropdownMenuTrigger className="min-h-10 rounded-md border border-line px-3 text-sm font-medium hover:bg-paper">Account</DropdownMenuTrigger>
    <DropdownMenuContent>
      {onProfile && <DropdownMenuItem onSelect={onProfile}>Prescription profile</DropdownMenuItem>}
      <DropdownMenuItem onSelect={onPassword}>Change password</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void onLogout()}><LogOut size={14} aria-hidden="true" /> Sign out</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const { endSession } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <Modal title="Change password" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          try {
            await api('/api/auth/password', { method: 'POST', body: JSON.stringify({ current, next }) });
            endSession();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not change the password');
            setBusy(false);
          }
        }}
      >
        <Field label="Current password">
          <TextInput type="password" value={current} onChange={(event) => setCurrent(event.target.value)} required />
        </Field>
        <Field label="New password">
          <TextInput type="password" value={next} minLength={8} onChange={(event) => setNext(event.target.value)} required />
        </Field>
        {error && <p className="text-sm text-rose-800">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Update</Button>
        </div>
      </form>
    </Modal>
  );
}
