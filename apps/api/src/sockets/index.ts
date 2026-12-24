import type { Server as HttpServer } from 'http';
import type { Express } from 'express';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { readCookie, SESSION_COOKIE, userFromToken } from '../lib';

export function attachSockets(server: HttpServer, app: Express) {
  const io = new Server(server, {
    cors: { origin: [env.WEB_ORIGIN], credentials: true },
    allowRequest: (request, callback) => {
      const { origin } = request.headers;
      const allowedOrigin = !origin || origin === env.WEB_ORIGIN;
      const secure = env.NODE_ENV !== 'production' || request.headers['x-forwarded-proto'] === 'https';
      callback(null, allowedOrigin && secure);
    },
  });
  app.set('io', io);

  io.use(async (socket, next) => {
    try {
      const token = readCookie(socket.request.headers.cookie, SESSION_COOKIE);
      const user = await userFromToken(token);
      if (!user) return next(new Error('unauthorized'));
      socket.data.user = user;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as { id: string; clinicId: string; role: string };
    socket.join(`clinic:${user.clinicId}`);
    const token = readCookie(socket.request.headers.cookie, SESSION_COOKIE);
    let checking = false;
    const refresh = setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        const current = await userFromToken(token);
        if (!current || current.id !== user.id || current.clinicId !== user.clinicId || current.role !== user.role) socket.disconnect(true);
      } catch {
        socket.disconnect(true);
      } finally {
        checking = false;
      }
    }, 60_000);
    refresh.unref();
    socket.once('disconnect', () => clearInterval(refresh));
  });

  return io;
}
