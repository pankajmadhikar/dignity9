import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Banner, Button, Modal } from '@/components/ui';
import { formatDay, formatWhen, statusLabel, vitalSummary } from '@/lib/format';
import { api } from '@/services/api';
import type { FollowUp, LabOrder, Vital } from '@/types';

type History = {
  visits: Array<{ id: string; createdAt: string; chiefComplaint: string | null; diagnosis: string | null; prescriptions: Array<{ id: string; version: number }> }>;
  nextVisitAfter: string | null;
  labOrders: LabOrder[];
  followUps: FollowUp[];
  latestVital: Vital | null;
};

export function ConsultationHistory({ patientId, visitId, patientName, onClose, onReturnFocus }: {
  patientId: string;
  visitId: string;
  patientName: string;
  onClose: () => void;
  onReturnFocus: () => void;
}) {
  const [pages, setPages] = useState<string[]>([]);
  const after = pages.at(-1);
  const chart = useQuery({
    queryKey: ['consultation-history', patientId],
    queryFn: ({ signal }) => api<History>(`/api/patients/${patientId}`, { signal }),
  });
  const older = useQuery({
    queryKey: ['consultation-history', patientId, after],
    enabled: Boolean(after),
    queryFn: ({ signal }) => api<History>(`/api/patients/${patientId}?view=visits&visitAfter=${encodeURIComponent(after ?? '')}`, { signal }),
  });
  const history = after ? older : chart;
  const record = history.data;
  const visits = record?.visits.filter((visit) => visit.id !== visitId) ?? [];
  return (
    <Modal title="Patient history" onClose={onClose} onCloseAutoFocus={(event) => {
      event.preventDefault();
      onReturnFocus();
    }}>
      <div className="max-h-[68vh] space-y-4 overflow-auto break-words pr-1 text-sm">
        <p className="font-medium">{patientName}</p>
        {history.isPending && <p role="status">Loading history…</p>}
        {history.isError && <Banner>{history.error.message}</Banner>}
        {record && <>
          {chart.data?.latestVital && <p>Latest recorded vitals: {vitalSummary(chart.data.latestVital)} · {formatWhen(chart.data.latestVital.recordedAt)}</p>}
          <section>
            <h3 className="font-serif text-xl">Visits and prescriptions</h3>
            <ul className="mt-2 divide-y divide-line">
              {visits.map((visit) => (
                <li key={visit.id} className="py-2">
                  <a className="font-medium text-teal underline" href={`/consult/${visit.id}`} target="_blank" rel="noreferrer">{formatWhen(visit.createdAt)}</a>
                  {visit.chiefComplaint && <p>{visit.chiefComplaint}</p>}
                  {visit.diagnosis && <p>Diagnosis: {visit.diagnosis}</p>}
                  <div className="flex flex-wrap gap-3">
                    {visit.prescriptions.map((prescription) => (
                      <a key={prescription.id} className="text-teal underline" href={`/api/prescriptions/${prescription.id}/pdf`} target="_blank" rel="noreferrer">
                        Prescription v{prescription.version}
                      </a>
                    ))}
                  </div>
                </li>
              ))}
              {!visits.length && <li>No earlier visits on this page.</li>}
            </ul>
            <div className="mt-2 flex gap-2">
              {pages.length > 0 && <Button variant="secondary" onClick={() => setPages(pages.slice(0, -1))}>Newer visits</Button>}
              {record.nextVisitAfter && <Button variant="secondary" onClick={() => {
                if (record.nextVisitAfter) setPages([...pages, record.nextVisitAfter]);
              }}>Older visits</Button>}
            </div>
          </section>
          <details>
            <summary className="cursor-pointer font-medium">Lab requests and reviewed reports</summary>
            <ul className="mt-2 space-y-2">
              {(chart.data?.labOrders ?? []).map((order) => (
                <li key={order.id}>
                  {order.testName} · {statusLabel(order.status)}
                  {order.reports.filter((report) => report.reviewedAt).map((report) => (
                    <a key={report.id} className="block text-teal underline" href={`/api/lab-reports/${report.id}/file`} target="_blank" rel="noreferrer">{report.fileName}</a>
                  ))}
                </li>
              ))}
              {!chart.data?.labOrders.length && <li>No lab requests.</li>}
            </ul>
          </details>
          <details>
            <summary className="cursor-pointer font-medium">Follow-ups</summary>
            <ul className="mt-2 space-y-2">
              {(chart.data?.followUps ?? []).map((task) => <li key={task.id}>{formatDay(task.dueDate)} · {statusLabel(task.status)}{task.instructions && ` · ${task.instructions}`}</li>)}
              {!chart.data?.followUps.length && <li>No follow-ups.</li>}
            </ul>
          </details>
        </>}
        <Button variant="secondary" onClick={onClose}>Back to consultation</Button>
      </div>
    </Modal>
  );
}
