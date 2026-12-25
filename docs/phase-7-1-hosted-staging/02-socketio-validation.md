# 02 — Socket.IO validation

The public staging `/socket.io` route returned **503**, and a WebSocket-only Socket.IO connection carrying a valid fictional Reception session and the canonical HTTPS Origin failed to connect. The route does not reach the Socket.IO server. The 503 does not prove that Socket.IO itself rejects unauthenticated or foreign-Origin handshakes.

Authenticated browser roles and HTTP queue state are separate evidence. Polling can keep the UI usable, but does not count as hosted real-time verification.

The new Compose package was tested locally through Caddy with a trusted local CA. An authenticated connection negotiated `websocket` and received a queue update after a fictional check-in. Anonymous and foreign-Origin handshakes were rejected. This is package verification, not hosted rollout evidence.

## Connection profile and acceptance

Run the [existing Express/Socket.IO entry point](../../apps/api/src/server.ts) behind one canonical HTTPS origin. Retain [Caddy proxy rules](../../deploy/Caddyfile) and the current [session and Origin checks](../../apps/api/src/sockets/index.ts). Start with one long-running API replica: queue events are currently emitted in-process. Vercel Functions can support bounded WebSockets, but using them for this app requires a separate integration and cross-instance event handling before they can replace the existing server. The current deployment has neither.

On the authorized hosted profile, record the negotiated `websocket` transport. Open two independently authenticated browser sessions and verify the same fixture moves through waiting, called and in consultation without reload or polling. Interrupt the network, restore it and confirm event delivery resumes. Test rejected foreign origins and unauthenticated sessions, and confirm a logged-out socket disconnects after the revalidation window. Capture statuses and timing without session values or patient identifiers.
