import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Banner, Button, Card, Field, Select, TextArea } from '@/components/ui';
import { api } from '@/services/api';

export const catalogueLabels = {
  SYMPTOM: 'Symptoms',
  DIAGNOSIS: 'Diagnoses',
  MEDICINE: 'Medicines',
  LAB_TEST: 'Laboratory tests',
};

type CatalogueKind = keyof typeof catalogueLabels;
export type Catalogue = { entries: Array<{ kind: CatalogueKind; label: string }> };

export function useCatalogue(enabled: boolean) {
  return useQuery({
    queryKey: ['catalogue'],
    queryFn: ({ signal }) => api<Catalogue>('/api/catalogue', { signal }),
    enabled,
    staleTime: 60_000,
  });
}

export function CatalogueEditor() {
  const catalogue = useCatalogue(true);
  const [kind, setKind] = useState<CatalogueKind>('MEDICINE');
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const entries = catalogue.data?.entries.filter((entry) => entry.kind === kind) ?? [];
  const text = draft ?? entries.map((entry) => entry.label).join('\n');

  return (
    <Card className="p-5">
      <h2 className="font-serif text-2xl">Consultation suggestions</h2>
      <p className="my-2 text-sm text-slate-500">Enter clinic-approved names, one per line. These appear as suggestions during consultation.</p>
      {kind === 'MEDICINE' && <p className="my-2 text-sm text-slate-500">For a branded medicine, enter <code>Brand | Generic name | Strength</code> on one line. Dose is entered by the doctor.</p>}
      {(error || catalogue.error) && <Banner>{error || catalogue.error?.message}</Banner>}
      {saved && <Banner tone="info">Suggestions saved.</Banner>}
      <form className="mt-3 space-y-3" onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        setSaved(false);
        try {
          await api(`/api/catalogue/${kind}`, {
            method: 'PUT',
            body: JSON.stringify({ labels: text.split('\n').map((entry) => entry.trim()).filter(Boolean) }),
          });
          await catalogue.refetch();
          setDraft(null);
          setSaved(true);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not save suggestions');
        } finally {
          setBusy(false);
        }
      }}>
        <Field label="List">
          <Select disabled={busy || draft !== null} value={kind} onChange={(event) => {
            setKind(event.target.value as CatalogueKind);
            setSaved(false);
            setError('');
          }}>
            {Object.entries(catalogueLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
        <Field label={catalogueLabels[kind]}>
          <TextArea disabled={busy || !catalogue.isSuccess} rows={8} value={text} onChange={(event) => {
            setDraft(event.target.value);
            setSaved(false);
          }} />
        </Field>
        <div className="flex gap-2">
          <Button disabled={busy || draft === null}>Save suggestions</Button>
          <Button type="button" variant="ghost" disabled={busy || draft === null} onClick={() => setDraft(null)}>Discard changes</Button>
        </div>
      </form>
    </Card>
  );
}
