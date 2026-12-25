import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useBlocker } from 'react-router-dom';
import { z } from 'zod';
import { Banner, Button, Field, Modal, Select, TextArea, TextInput } from '@/components/ui';
import { formatMobile, patientLine, todayYmd } from '@/lib/format';
import { ApiError, api } from '@/services/api';
import type { Patient, Sex } from '@/types';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter the patient name').max(120),
  mobile: z.string().trim().refine((value) => /^(?:91)?[6-9]\d{9}$/.test(value.replace(/\D/g, '')), 'Enter a valid Indian mobile number'),
  sex: z.enum(['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED']),
  dateOfBirth: z.string(),
  ageYears: z.string(),
  address: z.string(),
  emergencyContactName: z.string(),
  emergencyContactPhone: z.string(),
  allergies: z.string(),
  medicalHistory: z.string(),
  consentWhatsapp: z.boolean(),
  consentSms: z.boolean(),
}).superRefine(({ dateOfBirth, ageYears }, context) => {
  if (!dateOfBirth && (!/^\d+$/.test(ageYears) || Number(ageYears) > 120)) {
    context.addIssue({ code: 'custom', path: ['ageYears'], message: 'Enter an age from 0 to 120 or a date of birth' });
  }
  if (dateOfBirth > todayYmd()) {
    context.addIssue({ code: 'custom', path: ['dateOfBirth'], message: 'Date of birth cannot be in the future' });
  }
});

type FormValues = z.infer<typeof schema>;
type Duplicate = Pick<Patient, 'id' | 'patientCode' | 'fullName' | 'mobile' | 'sex' | 'dateOfBirth' | 'ageYears'>;

const empty: FormValues = {
  fullName: '',
  mobile: '',
  sex: 'UNDISCLOSED',
  dateOfBirth: '',
  ageYears: '',
  address: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  allergies: '',
  medicalHistory: '',
  consentWhatsapp: false,
  consentSms: false,
};

export function PatientForm({
  initial,
  patientId,
  canEditHistory = false,
  onSaved,
  onPendingChange,
  onCancel,
}: {
  initial?: Partial<FormValues>;
  patientId?: string;
  canEditHistory?: boolean;
  onSaved: (patient: Patient) => void;
  onPendingChange?: (pending: boolean) => void;
  onCancel?: () => void;
}) {
  const [error, setError] = useState('');
  const [duplicates, setDuplicates] = useState<Duplicate[] | null>(null);
  const [discard, setDiscard] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { ...empty, ...initial },
  });
  const dateOfBirth = form.watch('dateOfBirth');
  const { errors, isDirty, isSubmitting } = form.formState;
  const saving = useRef(false);
  const saved = useRef(false);
  const blocker = useBlocker(() => !saved.current && (isDirty || saving.current));

  useEffect(() => {
    onPendingChange?.(isDirty || isSubmitting);
  }, [isDirty, isSubmitting, onPendingChange]);

  useEffect(() => {
    if (!isDirty && !isSubmitting) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (saved.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty, isSubmitting]);

  async function save(values: FormValues, confirmDuplicate: boolean) {
    if (saving.current) return;
    saving.current = true;
    setError('');
    const payload = {
      ...values,
      dateOfBirth: values.dateOfBirth || null,
      ageYears: values.dateOfBirth ? null : values.ageYears ? Number(values.ageYears) : null,
      address: values.address || null,
      emergencyContactName: values.emergencyContactName || null,
      emergencyContactPhone: values.emergencyContactPhone || null,
      allergies: values.allergies || null,
      medicalHistory: values.medicalHistory || null,
      confirmDuplicate,
    };
    try {
      const path = patientId ? `/api/patients/${patientId}` : '/api/patients';
      const result = await api<{ patient: Patient }>(path, {
        method: patientId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      setDuplicates(null);
      saved.current = true;
      form.reset(values);
      onPendingChange?.(false);
      onSaved(result.patient);
    } catch (err) {
      const details = err instanceof ApiError ? err.details as { duplicates?: Duplicate[] } | undefined : undefined;
      if (details?.duplicates?.length) {
        setDuplicates(details.duplicates);
      } else {
        setError(err instanceof Error ? err.message : 'Could not save the patient');
      }
    } finally {
      saving.current = false;
    }
  }

  return (
    <>
    <form onChange={() => setDuplicates(null)} onSubmit={form.handleSubmit((values) => save(values, false))}>
      <fieldset className="min-w-0 space-y-4" disabled={isSubmitting}>
      <div className="grid gap-3 sm:grid-cols-2">
        <p className="text-sm text-slate-600 sm:col-span-2">Enter name, mobile, and either a date of birth or an age.</p>
        <Field label="Full name (required)">
          <TextInput autoFocus maxLength={120} aria-invalid={Boolean(errors.fullName)} {...form.register('fullName')} />
        </Field>
        <Field label="Mobile (required)">
          <TextInput inputMode="tel" aria-invalid={Boolean(errors.mobile)} {...form.register('mobile')} />
        </Field>
        <Field label="Sex">
          <Select {...form.register('sex')}>
            <option value="FEMALE">Female</option>
            <option value="MALE">Male</option>
            <option value="OTHER">Other</option>
            <option value="UNDISCLOSED">Prefer not to say</option>
          </Select>
        </Field>
        <Field label="Date of birth">
          <TextInput type="date" {...form.register('dateOfBirth')} />
        </Field>
        {!dateOfBirth && (
          <Field label="Age, if date of birth is unknown">
            <TextInput inputMode="numeric" {...form.register('ageYears')} />
          </Field>
        )}
      </div>
      {Object.entries(errors).map(([field, issue]) => <p key={field} role="alert" className="text-sm text-rose-800">{issue.message}</p>)}
      <details className="rounded-md bg-paper px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">Address and emergency contact</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Address">
            <TextInput {...form.register('address')} />
          </Field>
          <Field label="Emergency contact">
            <TextInput {...form.register('emergencyContactName')} />
          </Field>
          <Field label="Emergency phone">
            <TextInput {...form.register('emergencyContactPhone')} />
          </Field>
        </div>
      </details>
      <Field label="Allergies">
        <TextInput {...form.register('allergies')} placeholder="None recorded" />
      </Field>
      {canEditHistory && <Field label="Medical history, if provided">
        <TextArea {...form.register('medicalHistory')} />
      </Field>}
      <fieldset className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-3 text-sm">
        <legend className="pr-2 font-medium">Messaging consent (optional)</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" {...form.register('consentWhatsapp')} />
          WhatsApp consent
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" {...form.register('consentSms')} />
          SMS consent
        </label>
      </fieldset>
      {duplicates && (
        <Banner>
          <p>A matching patient already exists. Open that profile, or confirm this is a different person.</p>
          <ul className="mt-2 space-y-1">
            {duplicates.map((patient) => (
              <li key={patient.id}>
                <Link className="font-medium underline" to={`/patients/${patient.id}`}>
                  {patient.fullName}
                </Link>{' '}
                <span className="text-rose-800/80">
                  {patient.patientCode} · {formatMobile(patient.mobile)} · {patientLine(patient)}
                </span>
              </li>
            ))}
          </ul>
          <Button className="mt-3" type="button" variant="danger" onClick={form.handleSubmit((values) => save(values, true))}>
            Create a separate record
          </Button>
        </Banner>
      )}
      {error && <Banner>{error}</Banner>}
      <Button>{isSubmitting ? 'Saving…' : patientId ? 'Save changes' : 'Create patient'}</Button>
      {onCancel && <Button type="button" variant="ghost" className="ml-2" onClick={() => {
        if (isDirty) setDiscard(true);
        else onCancel();
      }}>Cancel</Button>}
      </fieldset>
    </form>
    {discard && <Modal title="Discard patient details?" onClose={() => setDiscard(false)}>
      <p className="text-sm">Unsaved changes to this form will be lost.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => setDiscard(false)}>Keep editing</Button>
        <Button variant="danger" onClick={onCancel}>Discard changes</Button>
      </div>
    </Modal>}
    {blocker.state === 'blocked' && <Modal title="Leave patient details?" onClose={blocker.reset}>
      <p className="text-sm">{isSubmitting ? 'Wait for the save result before leaving.' : 'Unsaved changes to this form will be lost.'}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={blocker.reset}>Keep editing</Button>
        <Button variant="danger" disabled={isSubmitting} onClick={blocker.proceed}>Leave without saving</Button>
      </div>
    </Modal>}
    </>
  );
}

export type { Sex };
