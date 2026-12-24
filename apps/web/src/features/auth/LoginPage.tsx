import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate } from 'react-router-dom';
import { z } from 'zod';
import { Banner, Button, Field, TextInput } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { api } from '@/services/api';

const schema = z.object({
  email: z.string().trim().email('Enter the staff email'),
  password: z.string().min(1, 'Enter the password'),
});

type LoginValues = z.infer<typeof schema>;

const frontendPreview = import.meta.env.VITE_FRONTEND_ONLY_PREVIEW === 'true';
const stagingDemo = import.meta.env.VITE_STAGING_DEMO_ACCOUNTS === 'true';
const demoPassword = 'Clinic#2026';
const displayedPassword = stagingDemo ? import.meta.env.VITE_STAGING_DEMO_PASSWORD : demoPassword;

const stagingAccounts = [
  ['Reception', 'reception@dignity.test'],
  ['Doctor', 'doctor@dignity.test'],
  ['Lab', 'lab@dignity.test'],
];
const localAccounts = [
  ...stagingAccounts,
  ['Admin', 'admin@dignity.test'],
];

export function LoginPage() {
  const { user, ready, refresh } = useAuth();
  const [error, setError] = useState('');
  const form = useForm<LoginValues>({
    resolver: zodResolver(schema),
    defaultValues: import.meta.env.DEV ? { email: 'reception@dignity.test', password: demoPassword } : { email: '', password: '' },
  });

  if (ready && user) return <Navigate to="/" replace />;

  return (
    <div className="grid min-h-screen bg-paper md:grid-cols-[1.1fr_0.9fr]">
      <section className="hidden flex-col justify-between bg-[#13242b] px-12 py-12 text-white md:flex">
        <div className="font-serif text-4xl">Dignity</div>
        <div>
          <p className="max-w-md font-serif text-5xl leading-tight">The outpatient day, on one desk.</p>
          <p className="mt-4 max-w-sm text-sm leading-6 text-white/70">
            Register the patient, keep the queue in step with the doctor, and leave a prescription that can be printed and found again.
          </p>
        </div>
        <p className="text-xs text-white/40">Single clinic · Asia/Kolkata</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <form
          className="w-full max-w-sm"
          onSubmit={form.handleSubmit(async (values) => {
            if (frontendPreview) {
              setError('Sign-in is unavailable. The staging backend is not connected yet.');
              return;
            }
            setError('');
            try {
              await api('/api/auth/login', { method: 'POST', body: JSON.stringify(values) });
              await refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Could not sign in');
            }
          })}
        >
          <div className="font-serif text-4xl md:hidden">Dignity</div>
          <h1 className="mt-2 font-serif text-3xl">Sign in</h1>
          <p className="mt-1 text-sm text-slate-500">
            {frontendPreview ? 'Staging preview: sign-in is unavailable until the backend is connected.' : 'Use the staff account issued for this clinic.'}
          </p>
          <div className="mt-6 space-y-3">
            <Field label="Email">
              <TextInput type="email" autoComplete="username" {...form.register('email')} />
            </Field>
            {form.formState.errors.email && <p className="text-sm text-rose-800">{form.formState.errors.email.message}</p>}
            <Field label="Password">
              <TextInput type="password" autoComplete="current-password" {...form.register('password')} />
            </Field>
            {form.formState.errors.password && <p className="text-sm text-rose-800">{form.formState.errors.password.message}</p>}
            {error && <Banner>{error}</Banner>}
            <Button className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? 'Signing in…' : 'Enter clinic'}
            </Button>
          </div>
          {(import.meta.env.DEV || frontendPreview || stagingDemo) && <div className="mt-8 rounded-2xl border border-line bg-card p-4 text-sm">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
              {stagingDemo ? 'Staging test accounts' : frontendPreview ? 'Local demo accounts' : 'Pilot accounts'}
            </div>
            {stagingDemo && <p className="mt-1 text-slate-500">Click an email to fill both fields. Use fictional patient data only.</p>}
            {frontendPreview && <p className="mt-1 text-slate-500">These sample accounts work only with a seeded local setup.</p>}
            <p className="mt-1 text-slate-500">Password for each: {displayedPassword}</p>
            <ul className="mt-3 space-y-1">
              {(stagingDemo ? stagingAccounts : localAccounts).map(([role, account]) => (
                <li key={account} className="flex justify-between gap-3">
                  <span>{role}</span>
                  {frontendPreview ? <span>{account}</span> : (
                    <button
                      type="button"
                      className="text-teal underline-offset-2 hover:underline"
                      disabled={form.formState.isSubmitting}
                      onClick={() => {
                        setError('');
                        form.reset({ email: account, password: displayedPassword });
                      }}
                    >
                      {account}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>}
        </form>
      </section>
    </div>
  );
}
