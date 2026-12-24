import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
import { useServerQuery } from '@/hooks/use-server-query';
import { formatWhen, patientLine } from '@/lib/format';
import type { LabOrder } from '@/types';
import { Badge, Banner, Button, Card, Field, Select, TextArea, TextInput } from '@/components/ui';

type LabPage = { orders: Array<LabOrder & { visit: { createdAt: string } }>; nextAfter: string | null };
const allowedFiles = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

export function LabsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const patientId = params.get('patientId') ?? '';
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [view, setView] = useState('open');
  const [pages, setPages] = useState<string[]>([]);
  const after = pages.at(-1) ?? '';
  const labs = useServerQuery<LabPage>(['labs', view, term, patientId, after],
    `/api/labs?${new URLSearchParams({ view, ...(term && { q: term }), ...(patientId && { patientId }), ...(after && { after }) })}`);
  const orders = labs.data?.orders ?? [];
  const [error, setError] = useState('');
  const [note, setNote] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTerm(search.trim());
      setPages([]);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {(error || labs.error) && <Banner>{error || labs.error?.message}</Banner>}
      {notice && <Banner tone="info">{notice}</Banner>}
      <p className="text-sm text-slate-500">Upload the laboratory file against the order. The report stays tied to that patient and visit.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Find laboratory orders"><TextInput value={search} maxLength={120} disabled={busy}
          onChange={(event) => setSearch(event.target.value)} placeholder="Patient name, mobile, code, visit ID or test" /></Field>
        <Field label="Worklist"><Select value={view} disabled={busy} onChange={(event) => { setView(event.target.value); setPages([]); }}>
          <option value="open">Open orders</option><option value="reviewed">Reviewed history</option>
        </Select></Field>
      </div>
      {patientId && <Link className="text-sm text-teal underline" to="/labs" onClick={() => setPages([])}>Show all patients</Link>}
      {(labs.isPending || search.trim() !== term) && <p role="status">Loading laboratory orders…</p>}
      {labs.isSuccess && search.trim() === term && orders.length === 0 && <Card className="p-5 text-sm text-slate-500">No matching laboratory orders.</Card>}
      {search.trim() === term && orders.map((order) => (
        <Card key={order.id} className="min-w-0 break-words p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-medium">{order.testName}</div>
              <div className="text-sm text-slate-500">
                {order.patient && (
                  <Link className="underline" to={`/patients/${order.patient.id}`}>{order.patient.fullName}</Link>
                )}
                {order.patient ? ` · ${order.patient.patientCode} · ${patientLine(order.patient)}` : ''}
              </div>
              <div className="text-xs text-slate-500">Visit {formatWhen(order.visit.createdAt)}</div>
            </div>
            <Badge value={order.status} />
          </div>
          <ul className="mt-2 space-y-1 text-sm">
            {order.reports.map((report) => (
              <li key={report.id} className="flex flex-wrap items-center justify-between gap-2">
                {user?.role === 'RECEPTIONIST' && !report.reviewedAt
                  ? <span>{report.fileName}</span>
                  : <a className="text-teal underline" href={`/api/lab-reports/${report.id}/file`} target="_blank" rel="noreferrer">{report.fileName}</a>}
                <span className="text-xs text-slate-500">{report.laboratory} · {formatWhen(report.reportedAt)} {report.reviewedAt ? '· reviewed' : '· awaiting review'}</span>
                {user?.role === 'DOCTOR' && !report.reviewedAt && (
                  <div className="w-full space-y-2">
                    <TextArea aria-label={`Review note for ${report.fileName}`} placeholder="Review note" value={note[report.id] ?? ''} onChange={(event) => setNote({ ...note, [report.id]: event.target.value })} />
                     <Button variant="secondary" disabled={busy} onClick={async () => {
                       if (inFlight.current) return;
                       inFlight.current = true;
                      setBusy(true);
                      setError('');
                      try {
                        await api(`/api/lab-reports/${report.id}/review`, {
                          method: 'POST',
                          body: JSON.stringify({ note: note[report.id] ?? '' }),
                        });
                         await Promise.all([
                          queryClient.invalidateQueries({ queryKey: ['labs'] }),
                          queryClient.invalidateQueries({ queryKey: ['tasks'] }),
                           queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
                           queryClient.invalidateQueries({ queryKey: ['patient', order.patientId] }),
                         ]);
                         setNotice(`Reviewed: ${report.fileName}`);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Could not review the report');
                       } finally {
                         inFlight.current = false;
                        setBusy(false);
                      }
                    }}>Mark this report reviewed</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
           {view === 'open' && <form
            className="mt-3 flex flex-wrap items-center gap-2"
            onSubmit={async (event) => {
               event.preventDefault();
               if (inFlight.current) return;
               const form = event.currentTarget;
               const data = new FormData(form);
               const file = data.get('file');
               if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024 || !allowedFiles.includes(file.type)) {
                 setError('Choose a PDF, PNG, JPEG or WebP file no larger than 10 MB.');
                 return;
               }
               data.set('patientId', order.patientId);
               data.set('visitId', order.visitId);
               inFlight.current = true;
               setBusy(true);
               setProgress(0);
               setError('');
               setNotice('');
               try {
                 await uploadReport(order.id, data, setProgress);
                 form.reset();
                 await Promise.all([
                   queryClient.invalidateQueries({ queryKey: ['labs'] }),
                   queryClient.invalidateQueries({ queryKey: ['patient', order.patientId] }),
                 ]);
                 setNotice(`Uploaded ${file.name} for ${order.patient?.fullName ?? 'the selected patient'}. Awaiting review.`);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Upload failed');
               } finally {
                 inFlight.current = false;
                 setProgress(null);
                setBusy(false);
              }
            }}
          >
             <input aria-label={`Report file for ${order.testName}`} name="file" type="file" accept={allowedFiles.join(',')} required disabled={busy} className="max-w-full text-sm" />
             <TextInput aria-label="Laboratory name" name="laboratory" placeholder="Laboratory name (optional)" disabled={busy} className="max-w-48" />
             <Button disabled={busy}>Upload report</Button>
           </form>}
        </Card>
      ))}
      {progress !== null && <p role="status">{progress < 100 ? `Uploading report: ${progress}%` : 'Upload transferred. Saving report…'}</p>}
      {(pages.length > 0 || labs.data?.nextAfter) && <nav aria-label="Laboratory order pages" className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy || !pages.length} onClick={() => setPages(pages.slice(0, -1))}>Previous orders</Button>
        <Button variant="secondary" disabled={busy || !labs.data?.nextAfter} onClick={() => {
          const next = labs.data?.nextAfter;
          if (next) setPages([...pages, next]);
        }}>Next orders</Button>
      </nav>}
    </div>
  );
}

function uploadReport(orderId: string, data: FormData, onProgress: (progress: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `/api/lab-orders/${orderId}/report`);
    request.responseType = 'json';
    request.timeout = 120_000;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round(event.loaded * 100 / event.total));
    };
    request.onload = () => {
      if (request.status === 201) resolve();
      else reject(new ApiError(request.status, request.response?.error ?? 'Could not upload the report'));
    };
    request.onerror = request.ontimeout = () => reject(new Error('Upload was not confirmed. Check the order before retrying.'));
    request.send(data);
  });
}
