import { UserProfile } from '../models/UserProfile.js';
import { getClerkUser, verifyClerkToken } from '../middleware/auth.js';
import { env } from '../config/env.js';

let io;
const socketModuleName = 'socket.io';
const socketModule = await import(socketModuleName).catch(() => null);

export function initializeRealtime(httpServer) {
  if (io) return io;
  if (!socketModule) {
    console.warn('Socket.IO is unavailable in this install; real-time events are disabled.');
    return null;
  }
  const origins = env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean);
  io = new socketModule.Server(httpServer, {
    cors: { origin: origins, credentials: true },
    transports: ['websocket', 'polling'],
  });
  io.use(async (socket, next) => {
    try {
      const userId = await verifyClerkToken(socket.handshake.auth?.token);
      const profile = await UserProfile.findOne({ user_id: userId }).select('role department').lean();
      let role = profile?.role;
      let department = profile?.department;
      if (!role) {
        const user = await getClerkUser(userId);
        role = user?.public_metadata?.role || 'user';
        department = user?.public_metadata?.department;
      }
      if (role !== 'admin' && role !== 'worker' && role !== 'user') return next(new Error('Workspace profile required'));
      socket.data.userId = userId;
      socket.data.role = role;
      socket.data.department = department;
      socket.join(`user:${userId}`);
      if (role === 'admin') socket.join('role:admin');
      if (role === 'worker' && department) socket.join(`department:${department}`);
      return next();
    } catch {
      return next(new Error('Authentication failed'));
    }
  });
  return io;
}

export function getRealtime() {
  return io;
}

export function publishTicketEvent(ticket, action) {
  if (!io || !ticket) return;
  const event = {
    ticket_id: String(ticket._id || ticket.id),
    department: ticket.department,
    status: ticket.status,
    action,
    occurred_at: new Date().toISOString(),
  };
  io.to('role:admin').emit('ticket:updated', event);
  if (ticket.department) io.to(`department:${ticket.department}`).emit('ticket:updated', event);
  if (ticket.user_id && !ticket.user_id.startsWith('alert:')) io.to(`user:${ticket.user_id}`).emit('ticket:updated', event);
}

export function publishIncidentEvent(incident, action) {
  if (!io || !incident) return;
  const event = {
    incident_id: String(incident._id || incident.id),
    department: incident.department,
    status: incident.status,
    title: incident.title,
    action,
    occurred_at: new Date().toISOString(),
  };
  io.to('role:admin').emit('incident:updated', event);
  if (incident.department) io.to(`department:${incident.department}`).emit('incident:updated', event);
}
