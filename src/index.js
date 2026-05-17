// src/index.js
import express    from 'express';
import dotenv     from 'dotenv';
import cors       from 'cors';
import { createServer } from 'http';
import { Server }       from 'socket.io';
import jwt              from 'jsonwebtoken';
import notificationRoutes from './routes/notificationRoutes.js';
import authRoutes              from './routes/authRoutes.js';
import ceoDeptRoutes           from './routes/ceo/departmentRoutes.js';
import ceoInvitationRoutes     from './routes/ceo/invitationRoutes.js';
import ceoTaskRoutes           from './routes/ceo/taskRoutes.js';
import managerDeptRoutes       from './routes/manager/departmentRoutes.js';
import managerInvitationRoutes from './routes/manager/invitationRoutes.js';
import managerTaskRoutes       from './routes/manager/taskRoutes.js';
import staffTaskRoutes         from './routes/staff/taskRoutes.js';
import organizationRoutes      from './routes/organizationRoutes.js';
import chatRoutes              from './routes/chatRoutes.js';

import prisma                  from './lib/prisma.js';
import { setupSocketHandlers } from './socket/socketHandlers.js';
import whiteboardRoutes from './routes/whiteboardRoutes.js';
import { setupWhiteboardHandlers } from './socket/whiteboardHandlers.js';
import calendarRoutes from './routes/calendarRoutes.js';
dotenv.config();

const app        = express();
const httpServer = createServer(app);
const PORT       = process.env.PORT || 5000;

// ─── Socket.IO ────────────────────────────────────────────────────────────────
const io = new Server(httpServer, {
  cors: {
    origin:      process.env.FRONTEND_URL || 'http://localhost:5173',
    methods:     ['GET', 'POST'],
    credentials: true,
  },
});

// Socket auth middleware
io.use(async (socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.split(' ')[1];

    if (!token) return next(new Error('Authentication error: no token'));

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user    = await prisma.user.findUnique({
      where:  { id: decoded.id },
      select: { id: true, name: true, email: true, role: true, organizationId: true },
    });

    if (!user) return next(new Error('Authentication error: user not found'));

    socket.userId = user.id;
    socket.user   = user;
    next();
  } catch (err) {
    next(new Error('Authentication error: ' + err.message));
  }
});

setupSocketHandlers(io);
setupWhiteboardHandlers(io);
// ─── Global Middleware ────────────────────────────────────────────────────────
app.use(cors({
  origin:      process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use((req, res, next) => {
  req.io = io;
  next();
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static('uploads'));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth',                authRoutes);
app.use('/api/chat',                chatRoutes);

app.use('/api/ceo/departments',     ceoDeptRoutes);
app.use('/api/ceo/invitations',     ceoInvitationRoutes);
app.use('/api/ceo/tasks',           ceoTaskRoutes);

app.use('/api/manager/departments', managerDeptRoutes);
app.use('/api/manager/invitations', managerInvitationRoutes);
app.use('/api/manager/tasks',       managerTaskRoutes);
app.use('/api/notifications', notificationRoutes);
// Backward-compatible shared routes
app.use('/api/departments',         ceoDeptRoutes);
app.use('/api/organizations',       organizationRoutes);
app.use('/api/invitations',         ceoInvitationRoutes);
app.use('/api/tasks',               ceoTaskRoutes);
app.use('/api/staff/tasks',         staffTaskRoutes);
app.use('/api/whiteboards', whiteboardRoutes);
app.use('/api/calendar', calendarRoutes);


// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ message: 'TeamDeskPro API', version: '2.0.0' });
});

// ─── Global Error Handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.stack);
  res.status(500).json({ message: 'Something went wrong!', error: err.message });
});

// ─── Start (httpServer instead of app.listen) ─────────────────────────────────
httpServer.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});

export { io };