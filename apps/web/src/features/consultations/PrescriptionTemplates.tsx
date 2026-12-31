import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Banner, Button, Field, Select, TextInput } from '@/components/ui';
import { api } from '@/services/api';
import type { RxItem } from '@/types';

type Template = { id: string; name: string; items: RxItem[]; advice: string | null };

export function PrescriptionTemplates({ items, occupied, onApply }: {
  items: RxItem[];
  occupied: number;
  onApply?: (template: Template) => void;
}) {
  const [open, setOpen] = useState(false);
  const templates = useQuery({
    queryKey: ['prescription-templates'],
    queryFn: () => api<{ templates: Template[] }>('/api/prescription-templates'),
    enabled: open,
    staleTime: 60_000,
  });
  const [selection, setSelection] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const chosen = templates.data?.templates.find((template) => template.id === selection);
  const medicines = items.filter((item) => item.medicineName.trim());
  const matches = templates.data?.templates.filter((template) => template.name.toLowerCase().includes(search.trim().toLowerCase()));
  const overLimit = chosen && occupied + chosen.items.length > 30;

  return (
    <details className="rounded-xl border border-line bg-white p-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">Clinic prescription templates</summary>
      <div className="mt-3 space-y-3">
        {(error || templates.error) && <Banner>{error || templates.error?.message}</Banner>}
        {message && <Banner tone="info">{message}</Banner>}
        {open && templates.isPending && <p role="status" className="text-sm">Loading templates…</p>}
        <Field label="Search templates">
          <TextInput value={search} onChange={(event) => { setSearch(event.target.value); setSelection(''); }} />
        </Field>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Choose a template">
            <Select value={selection} onChange={(event) => setSelection(event.target.value)}>
              <option value="">Choose…</option>
              {matches?.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
            </Select>
          </Field>
          {onApply && <Button variant="secondary" disabled={!chosen || busy || Boolean(overLimit)} onClick={() => {
            if (chosen && !overLimit) {
              onApply(chosen);
              setMessage('Template medicines added to this draft. Review them before approving.');
            }
          }}>Add template medicines</Button>}
          <Button variant="ghost" disabled={!chosen || busy} onClick={async () => {
            if (!chosen || !window.confirm(`Delete the clinic template “${chosen.name}”?`)) return;
            setBusy(true);
            setError('');
            setMessage('');
            try {
              await api(`/api/prescription-templates/${chosen.id}`, { method: 'DELETE' });
              setSelection('');
              await templates.refetch();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Could not delete this template');
            } finally {
              setBusy(false);
            }
          }}>Delete template</Button>
        </div>
        {matches?.length === 0 && <p className="text-sm">No matching templates.</p>}
        {chosen && <div className="space-y-2 text-sm">
          <h4 className="font-medium">Template preview</h4>
          <ul className="list-disc space-y-1 pl-5">
            {chosen.items.map((item, index) => (
              <li key={index}>
                <span className="font-medium">{[item.brandName ? `${item.brandName} (${item.medicineName})` : item.medicineName, item.strength, item.formulation].filter(Boolean).join(' · ')}</span>
                <p>{[item.dosage, item.frequency, item.mealTiming?.toLowerCase().replaceAll('_', ' '), item.duration, item.route, item.quantity, item.instructions].filter(Boolean).join(' · ')}</p>
              </li>
            ))}
          </ul>
          {chosen.advice && <p>Advice: {chosen.advice}</p>}
          {overLimit && <p>Remove rows before adding this template. A prescription can have up to 30 medicines.</p>}
        </div>}
        {onApply && <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          setMessage('');
          try {
            const { template } = await api<{ template: Template }>('/api/prescription-templates', {
              method: 'POST',
              body: JSON.stringify({ name, items: medicines }),
            });
            setName('');
            setSearch('');
            setSelection(template.id);
            setMessage('Medicine template saved.');
            await templates.refetch();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save this template');
          } finally {
            setBusy(false);
          }
        }}>
          <Field label="New template name">
            <TextInput value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={80} required />
          </Field>
          <Button variant="secondary" disabled={busy || !medicines.length || name.trim().length < 2}>Save medicine rows</Button>
        </form>}
        <p className="text-xs text-slate-500">Templates are shared with clinic doctors. Use a generic name and keep patient-specific information out of medicine instructions.</p>
      </div>
    </details>
  );
}
