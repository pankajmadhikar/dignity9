import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate } from 'react-router-dom';
import { z } from 'zod';
import { Banner, Button, Field, TextInput } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { api } from '@/services/api';
import hospitalLogo from '../../../../api/src/assets/dignity9-hospital.png';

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
    <main className="grid min-h-dvh place-items-center bg-paper px-4 py-8">
      <section className="w-full max-w-md rounded-lg border border-line bg-card p-5 sm:p-8">
        <form
          className="w-full"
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
          <img src={hospitalLogo} alt="Dignity 9 Multispeciality Hospital" className="w-56 max-w-full" />
          <h1 className="mt-4 text-2xl">Sign in</h1>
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
          {(import.meta.env.DEV || frontendPreview || stagingDemo) && <div className="mt-5 border-t border-line pt-4 text-sm">
            <div className="font-semibold text-ink">
              {stagingDemo ? 'Staging test accounts' : frontendPreview ? 'Local demo accounts' : 'Pilot accounts'}
            </div>
            {stagingDemo && <p className="mt-1 text-slate-500">Click an email to fill both fields. Use fictional patient data only.</p>}
            {frontendPreview && <p className="mt-1 text-slate-500">These sample accounts work only with a seeded local setup.</p>}
            <p className="mt-1 text-slate-500">Password for each: {displayedPassword}</p>
            <ul className="mt-3 space-y-1">
              {(stagingDemo ? stagingAccounts : localAccounts).map(([role, account]) => (
                <li key={account} className="flex flex-wrap items-center justify-between gap-x-3">
                  <span>{role}</span>
                  {frontendPreview ? <span>{account}</span> : (
                    <button
                      type="button"
                      className="min-h-8 break-all text-left text-teal-dark underline-offset-2 hover:underline"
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
        <details className="mt-5 border-t border-line pt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-teal-dark">Hospital gallery</summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <figure>
              <img src="/hospital/hospital-reception.jpg" alt="Dignity 9 hospital reception and main corridor" loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
              <figcaption className="mt-1">Hospital reception</figcaption>
            </figure>
            <figure>
              <img src="/hospital/hospital-opening.jpg" alt="Ribbon cutting at the opening of Dignity 9 Hospital" loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
              <figcaption className="mt-1">Hospital opening</figcaption>
            </figure>
          </div>
          <a className="mt-3 inline-block font-medium text-teal-dark underline" href="https://dignity9hospital.com/gallery/" target="_blank" rel="noreferrer">View the hospital gallery</a>
        </details>
      </section>
    </main>
  );
}
