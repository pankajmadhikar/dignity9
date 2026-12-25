import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { Banner } from '@/components/ui';
import { formatDay } from '@/lib/format';
import { api } from '@/services/api';

type Portal = {
  clinic: { name: string };
  patient: { fullName: string; patientCode: string };
  expiresAt: string;
  prescriptions: Array<{ id: string; createdAt: string; version: number }>;
  reports: Array<{ id: string; fileName: string; reportedAt: string; labOrder: { testName: string } | null }>;
  followUps: Array<{ id: string; dueDate: string; instructions: string | null }>;
};

export function PortalPage() {
  const { token = '' } = useParams();
  const portal = useQuery({
    queryKey: ['portal', token],
    retry: false,
    queryFn: () => api<Portal>(`/api/portal/${token}`),
  });

  if (portal.isError) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Banner>This link is unavailable. Ask the clinic for a new one.</Banner>
      </div>
    );
  }
  if (!portal.data) return <p className="px-4 py-16 text-sm text-slate-500">Opening your records…</p>;
  const { data } = portal;

  return (
    <main className="mx-auto max-w-xl space-y-4 break-words px-4 py-8">
      <header>
        <p className="text-sm font-semibold text-teal-dark">Dignity 9 · {data.clinic.name}</p>
        <h1 className="mt-2 text-2xl">{data.patient.fullName}</h1>
        <p className="text-sm text-slate-600">{data.patient.patientCode} · Link expires {formatDay(data.expiresAt)}</p>
      </header>
      <div className="worklist">
      <section className="p-4">
        <h2 className="text-lg">Prescriptions</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {data.prescriptions.length === 0 && <li className="text-slate-500">None shared yet.</li>}
          {data.prescriptions.map((item) => (
            <li key={item.id}>
              <a className="text-teal underline" href={`/api/portal/${token}/prescriptions/${item.id}/pdf`}>
                Prescription v{item.version} · {formatDay(item.createdAt)}
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section className="p-4">
        <h2 className="text-lg">Laboratory reports</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {data.reports.length === 0 && <li className="text-slate-500">None shared yet.</li>}
          {data.reports.map((item) => (
            <li key={item.id}>
              <a className="text-teal underline" href={`/api/portal/${token}/reports/${item.id}/file`}>
                {item.labOrder?.testName ?? item.fileName}
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section className="p-4">
        <h2 className="text-lg">Follow-ups</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {data.followUps.length === 0 && <li className="text-slate-500">No follow-up is scheduled.</li>}
          {data.followUps.map((item) => (
            <li key={item.id}>
              <span className="font-medium">{formatDay(item.dueDate)}</span>
              {item.instructions ? ` · ${item.instructions}` : ''}
            </li>
          ))}
        </ul>
      </section>
      </div>
    </main>
  );
}
