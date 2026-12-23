import { HttpError } from './errors';

export function perMinuteLimit(limit: number, message: string) {
  const capacity = 10_000;
  const counts = new Map<string, number>();
  let minute = -1;
  return (key: string) => {
    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) {
      counts.clear();
      minute = now;
    }
    const count = counts.get(key) ?? 0;
    if (count >= limit || (count === 0 && counts.size >= capacity)) throw new HttpError(429, message);
    counts.set(key, count + 1);
  };
}
