import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Banner, Button, Modal } from '@/components/ui';
import { api } from '@/services/api';

type Point = [number, number];
type Signature = Point[][];
type Profile = {
  name: string;
  specialty: string | null;
  registrationNo: string | null;
  prescriptionPhone: string | null;
  signature: Signature | null;
};

export function DoctorProfileDialog({ onClose }: { onClose: () => void }) {
  const [profile, setProfile] = useState<Profile>();
  const [signature, setSignature] = useState<Signature>([]);
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const drawing = useRef<{ pointer: number; points: Point[] } | null>(null);
  const [active, setActive] = useState<Point[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    api<Profile>('/api/doctor-profile', { signal: controller.signal }).then((data) => {
      setProfile(data);
      setSignature(data.signature ?? []);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load your profile');
    });
    return () => controller.abort();
  }, []);

  function point(event: PointerEvent<SVGSVGElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return [
      Math.round(Math.max(0, Math.min(600, (event.clientX - rect.left) * 600 / rect.width))),
      Math.round(Math.max(0, Math.min(180, (event.clientY - rect.top) * 180 / rect.height))),
    ];
  }

  function endStroke(event: PointerEvent<SVGSVGElement>, cancelled = false) {
    const stroke = drawing.current;
    if (stroke?.pointer !== event.pointerId) return;
    drawing.current = null;
    setActive([]);
    if (!cancelled && stroke.points.length > 1) {
      setSignature((previous) => [...previous, stroke.points]);
      setChanged(true);
      setNotice('');
    }
  }

  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('/api/doctor-profile/signature', {
        method: 'PUT', body: JSON.stringify({ signature: signature.length ? signature : null }),
      });
      setChanged(false);
      setNotice(signature.length ? 'Signature saved for future approvals.' : 'Signature removed from future approvals.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the signature');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Prescription profile" onClose={() => { if (!busy) onClose(); }}>
      <div className="space-y-3 text-sm">
        {error && <Banner>{error}</Banner>}
        {notice && <Banner tone="info">{notice}</Banner>}
        {!profile && !error && <p role="status">Loading profile…</p>}
        {profile && <>
          <dl className="grid grid-cols-2 gap-2">
            <dt>Name</dt><dd className="font-medium">{profile.name}</dd>
            <dt>Specialty</dt><dd>{profile.specialty || 'Not set'}</dd>
            <dt>Registration number</dt><dd>{profile.registrationNo || 'Not set'}</dd>
            <dt>Work phone</dt><dd>{profile.prescriptionPhone || 'Not set'}</dd>
          </dl>
          <p>Ask the clinic administrator to update these details.</p>
          <p id="signature-help">Draw your signature below. Saving applies it to future prescription approvals. Earlier versions keep their original signature.</p>
          <div className="rounded-md border border-line bg-white">
            <svg viewBox="0 0 600 180" className="block aspect-[10/3] w-full touch-none select-none"
              role="img" aria-label="Signature drawing area" aria-describedby="signature-help"
              onPointerDown={(event) => {
                if (busy || drawing.current || event.button !== 0 || signature.length >= 40) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                const points = [point(event)];
                drawing.current = { pointer: event.pointerId, points };
                setActive(points);
              }}
              onPointerMove={(event) => {
                const stroke = drawing.current;
                if (stroke?.pointer !== event.pointerId || stroke.points.length >= 1200) return;
                const [x, y] = point(event);
                const [lastX, lastY] = stroke.points[stroke.points.length - 1];
                if (Math.hypot(x - lastX, y - lastY) < 2) return;
                stroke.points.push([x, y]);
                setActive([...stroke.points]);
              }}
              onPointerUp={(event) => endStroke(event)}
              onPointerCancel={(event) => endStroke(event, true)}
              onLostPointerCapture={(event) => endStroke(event, true)}>
              {[...signature, active].map((stroke, index) => (
                <polyline key={index} points={stroke.map((p) => p.join(',')).join(' ')}
                  fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              ))}
            </svg>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" disabled={busy || !signature.length} onClick={() => {
              setSignature([]);
              setChanged(true);
              setNotice('');
            }}>Clear signature</Button>
            <Button type="button" disabled={busy || !changed || Boolean(active.length)} onClick={() => void save()}>
              {signature.length ? 'Save signature' : 'Remove saved signature'}
            </Button>
          </div>
        </>}
      </div>
    </Modal>
  );
}
