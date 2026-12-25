import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuth } from '@/features/auth/auth-context';
import { formatDay, formatMobile, formatWhen, patientLine, statusLabel, vitalSummary } from '@/lib/format';
import type { ClinicalAlert, FollowUp, LabOrder, Patient, Vital } from '@/types';
import { PatientForm } from '@/components/forms/PatientForm';
import { Badge, Banner, Button, Card } from '@/components/ui';

type Chart = {
  access: string;
  patient: Patient;
  latestVital: Vital | null;
  visits: Array<{
    id: string;
    createdAt: string;
    chiefComplaint: string | null;
    diagnosis: string | null;
    latestVital: Vital | null;
    doctor: { name: string } | null;
    queue: { status: string; tokenNumber: number } | null;
    prescriptions: Array<{ id: string; version: number }>;
  }>;
  documents: Array<{ id: string; fileName: string; docType: string; createdAt: string }>;
  labOrders: LabOrder[];
  followUps: FollowUp[];
  alerts: ClinicalAlert[];
  nextVisitAfter: string | null;
};

export function PatientPage() {
  const { id = '' } = useParams();
  return <PatientChart key={id} id={id} />;
}

function PatientChart({ id }: { id: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [pages, setPages] = useState<string[]>([]);
  const visitAfter = pages.at(-1);
  const chartQuery = useQuery({ queryKey: ['patient', id], queryFn: ({ signal }) => api<Chart>(`/api/patients/${id}`, { signal }) });
  const historyQuery = useQuery({
    queryKey: ['patient', id, 'visits', visitAfter],
    queryFn: ({ signal }) => api<Chart>(`/api/patients/${id}?view=visits&visitAfter=${encodeURIComponent(visitAfter ?? '')}`, { signal }),
    enabled: Boolean(visitAfter),
  });
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState<{ id: string; url: string } | null>(null);
  const [shareError, setShareError] = useState('');
  const [shareBusy, setShareBusy] = useState(false);
  const canEdit = user && user.role !== 'LAB';
  const linksQuery = useQuery({
    queryKey: ['share-links', id],
    queryFn: () => api<{ links: Array<{ id: string; createdAt: string; expiresAt: string }> }>(`/api/patients/${id}/share-links`),
    enabled: Boolean(canEdit),
  });
  const chart = chartQuery.data;

  if (chartQuery.isError) return <Banner>{chartQuery.error.message}</Banner>;
  if (!chart) return <p className="text-sm text-slate-500">Loading the chart…</p>;
  const { patient } = chart;
  const history = visitAfter ? historyQuery.data : chart;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Card className="min-w-0 break-words p-5">
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{patient.patientCode}</div>
        <h2 className="text-2xl leading-tight">{patient.fullName}</h2>
        <p className="text-sm text-slate-500">{patientLine(patient)} · {formatMobile(patient.mobile)}</p>
        {patient.dateOfBirth && <p className="text-sm text-slate-500">Born {formatDay(patient.dateOfBirth)}</p>}
        {patient.allergies && <p className="mt-3 text-sm text-rose-800">Allergies: {patient.allergies}</p>}
        {patient.medicalHistory && <p className="mt-2 text-sm"><strong>Medical history:</strong> {patient.medicalHistory}</p>}
        {chart.latestVital && <div className="mt-3 text-sm">
          <p className="font-medium">Latest recorded vitals</p>
          <p>{vitalSummary(chart.latestVital)} · {formatWhen(chart.latestVital.recordedAt)}</p>
        </div>}
        {patient.address && <p className="mt-2 text-sm text-slate-600">{patient.address}</p>}
        <p className="mt-3 text-xs text-slate-500">
          WhatsApp {patient.consentWhatsapp ? 'allowed' : 'not consented'} · SMS {patient.consentSms ? 'allowed' : 'not consented'}
        </p>
        {canEdit && (
          <div className="mt-4 flex flex-wrap gap-2">
            {!editing && <Button variant="secondary" onClick={() => setEditing(true)}>Edit details</Button>}
            <Button
              variant="secondary"
              disabled={shareBusy}
              onClick={async () => {
                setShareBusy(true);
                setShareError('');
                try {
                  const created = await api<{ id: string; url: string }>(`/api/patients/${patient.id}/share-links`, {
                    method: 'POST',
                    body: JSON.stringify({ days: 7 }),
                  });
                  setLink(created);
                  await linksQuery.refetch();
                } catch (err) {
                  setShareError(err instanceof Error ? err.message : 'Could not create a patient link');
                } finally {
                  setShareBusy(false);
                }
              }}
            >
              Create patient link
            </Button>
          </div>
        )}
        {canEdit && (
          <details open={Boolean(link)} className="mt-3 space-y-2 text-sm text-slate-600">
            <summary className="font-medium text-teal-dark">Patient link history</summary>
            <p>New links include prescriptions already approved and lab reports already reviewed.</p>
            {link && linksQuery.data?.links.some((item) => item.id === link.id) && <p className="break-all">Share this expiring link: {link.url}</p>}
            {(shareError || linksQuery.error) && <Banner>{shareError || linksQuery.error?.message}</Banner>}
            {linksQuery.data?.links.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{formatWhen(item.createdAt)} · expires {formatDay(item.expiresAt)}</span>
                <Button variant="ghost" disabled={shareBusy} onClick={async () => {
                  setShareBusy(true);
                  setShareError('');
                  try {
                    await api(`/api/patients/${patient.id}/share-links/${item.id}`, { method: 'DELETE' });
                    if (link?.id === item.id) setLink(null);
                    await linksQuery.refetch();
                  } catch (err) {
                    setShareError(err instanceof Error ? err.message : 'Could not revoke the link');
                  } finally {
                    setShareBusy(false);
                  }
                }}>Revoke</Button>
              </div>
            ))}
          </details>
        )}
        {editing && (
          <div className="mt-4">
            <PatientForm
              patientId={patient.id}
              onCancel={() => setEditing(false)}
              canEditHistory={user?.role === 'DOCTOR' || user?.role === 'ADMIN'}
              initial={{
                fullName: patient.fullName,
                mobile: patient.mobile,
                sex: patient.sex,
                dateOfBirth: patient.dateOfBirth?.slice(0, 10) ?? '',
                ageYears: patient.ageYears == null ? '' : String(patient.ageYears),
                address: patient.address ?? '',
                emergencyContactName: patient.emergencyContactName ?? '',
                emergencyContactPhone: patient.emergencyContactPhone ?? '',
                allergies: patient.allergies ?? '',
                medicalHistory: patient.medicalHistory ?? '',
                consentWhatsapp: Boolean(patient.consentWhatsapp),
                consentSms: Boolean(patient.consentSms),
              }}
              onSaved={(saved) => {
                queryClient.setQueryData<Chart>(['patient', id], (current) => (current ? { ...current, patient: saved } : current));
                setEditing(false);
              }}
            />
          </div>
        )}
      </Card>
      <nav aria-label="Patient record sections" className="section-links">
        <a href="#patient-visits">Visits</a>
        {canEdit && <a href="#patient-follow-ups">Follow-ups</a>}
        <a href="#patient-laboratory">Laboratory</a>
        <a href="#patient-documents">Documents</a>
      </nav>
      <div className="min-w-0 space-y-4 break-words">
        {chart.alerts.length > 0 && (
          <div className="space-y-2">
            {chart.alerts.map((alert) => (
              <Banner key={alert.id} tone={alert.severity === 'HIGH' ? 'error' : 'info'}>
                {alert.message}
              </Banner>
            ))}
          </div>
        )}
        <Card id="patient-visits" className="p-4 sm:p-5">
          <h3 className="font-serif text-2xl">Visits</h3>
          <ul className="mt-3 divide-y divide-line">
            {history?.visits.map((visit) => (
              <li key={visit.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{formatWhen(visit.createdAt)}</div>
                    <div className="text-sm">{visit.chiefComplaint}</div>
                    {visit.diagnosis && <div className="text-sm text-slate-600">{visit.diagnosis}</div>}
                    {visit.latestVital && <p className="text-xs text-slate-600">{vitalSummary(visit.latestVital)} · {formatWhen(visit.latestVital.recordedAt)}</p>}
                    <div className="text-xs text-slate-500">{visit.doctor?.name}</div>
                    {visit.prescriptions.map((prescription) => (
                      <a key={prescription.id} className="mr-2 inline-block text-xs text-teal underline" href={`/api/prescriptions/${prescription.id}/pdf`} target="_blank" rel="noreferrer">
                        Prescription v{prescription.version}
                      </a>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    {visit.queue && <Badge value={visit.queue.status}>{statusLabel(visit.queue.status)}</Badge>}
                    <Link className="text-sm text-teal underline" to={`/consult/${visit.id}`}>
                      Open
                    </Link>
                  </div>
                </div>
              </li>
            ))}
            {history?.visits.length === 0 && <li className="py-3 text-sm text-slate-500">No visits to show.</li>}
          </ul>
          {visitAfter && historyQuery.isPending && <p role="status" className="text-sm">Loading earlier visits…</p>}
          {visitAfter && historyQuery.isError && <Banner>{historyQuery.error.message}</Banner>}
          {(pages.length > 0 || history?.nextVisitAfter) && (
            <nav aria-label="Visit history pages" className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" disabled={!pages.length} onClick={() => setPages(pages.slice(0, -1))}>Newer visits</Button>
              <Button variant="secondary" disabled={!history?.nextVisitAfter} onClick={() => {
                if (history?.nextVisitAfter) setPages([...pages, history.nextVisitAfter]);
              }}>Older visits</Button>
            </nav>
          )}
        </Card>
        {canEdit && <Card id="patient-follow-ups" className="p-4 sm:p-5">
          <h3 className="font-serif text-2xl">Follow-up history</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {chart.followUps.map((task) => (
              <li key={task.id}>
                <span>{formatDay(task.dueDate)} · {statusLabel(task.status)}</span>
                {task.instructions && <p className="text-slate-600">{task.instructions}</p>}
              </li>
            ))}
            {chart.followUps.length === 0 && <li className="text-slate-500">No follow-ups recorded.</li>}
          </ul>
        </Card>}
        <Card id="patient-laboratory" className="p-4 sm:p-5">
          <h3 className="font-serif text-2xl">Laboratory</h3>
          <Link className="text-sm text-teal underline" to={`/labs?patientId=${encodeURIComponent(patient.id)}`}>Find laboratory orders for this patient</Link>
          <ul className="mt-3 space-y-3">
            {chart.labOrders.map((order) => (
              <li key={order.id}>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{order.testName}</span>
                  <Badge value={order.status}>{statusLabel(order.status)}</Badge>
                </div>
                {order.reports.map((report) => (
                  user?.role === 'RECEPTIONIST' && !report.reviewedAt
                    ? <span key={report.id} className="mt-1 block text-sm">{report.fileName} · Awaiting review</span>
                    : <a key={report.id} className="mt-1 block text-sm text-teal underline" href={`/api/lab-reports/${report.id}/file`} target="_blank" rel="noreferrer">
                      {report.fileName} · {formatWhen(report.reportedAt)}
                    </a>
                ))}
              </li>
            ))}
            {chart.labOrders.length === 0 && <li className="text-sm text-slate-500">No laboratory orders.</li>}
          </ul>
        </Card>
        <Card id="patient-documents" className="p-4 sm:p-5">
          <h3 className="font-serif text-2xl">Documents</h3>
          {canEdit && (
            <form
              className="mt-3 flex flex-wrap items-center gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                await api(`/api/patients/${patient.id}/documents`, { method: 'POST', body: data });
                form.reset();
                await queryClient.invalidateQueries({ queryKey: ['patient', id] });
              }}
            >
              <select name="docType" className="rounded-lg border border-line bg-white px-3 py-2 text-sm">
                <option value="REFERRAL">Referral</option>
                <option value="OTHER">Other</option>
              </select>
              <input name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required className="max-w-full text-sm" />
              <Button>Upload</Button>
            </form>
          )}
          <ul className="mt-3 space-y-1 text-sm">
            {chart.documents.map((document) => (
              <li key={document.id}>
                <a className="text-teal underline" href={`/api/patients/documents/${document.id}/file`} target="_blank" rel="noreferrer">
                  {document.fileName}
                </a>
                <span className="text-slate-500"> · {document.docType} · {formatDay(document.createdAt)}</span>
              </li>
            ))}
            {chart.documents.length === 0 && <li className="text-slate-500">No documents uploaded.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
