#!/bin/sh
set -e
if [ -z "$CI" ]; then
  export DATABASE_URL="postgresql://apple@localhost:5432/dignity9_test?schema=public"
fi
node -e '
  const url = new URL(process.env.DATABASE_URL);
  if (!url.pathname.endsWith("_test") ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("API fixtures require a loopback PostgreSQL database ending in _test");
  }
'
cd "$(dirname "$0")/.."
npx prisma migrate deploy
npx vitest run
