import prisma from '../lib/prisma.js';

// ─── Create notification utility ──────────────────────────────────────────────
export const createNotification = async ({
  userId,
  title,
  message,
  type = 'OTHER',
  referenceId = null,
  referenceType = null,
  organizationId,
  io = null, // pass socket io instance for real-time
}) => {
  try {
    const notification = await prisma.notification.create({
      data: {
        userId,
        title,
        message,
        type,
        referenceId: referenceId ? parseInt(referenceId) : null,
        referenceType,
        organizationId,
      },
      include: {
        user: { select: { id: true, name: true } },
      },
    });

    // Send real-time via socket if available
    if (io) {
      io.to(`user_${userId}`).emit('new_notification', notification);
    }

    return notification;
  } catch (error) {
    console.error('createNotification error:', error);
  }
};

// ─── Get user notifications ───────────────────────────────────────────────────
export const getNotifications = async (req, res) => {
  try {
    const userId = req.user.id;
    const { unreadOnly } = req.query;

    const where = { userId };
    if (unreadOnly === 'true') where.isRead = false;

    const notifications = await prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const unreadCount = await prisma.notification.count({
      where: { userId, isRead: false },
    });

    res.json({ success: true, data: { notifications, unreadCount } });
  } catch (error) {
    console.error('getNotifications error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Mark notification as read ────────────────────────────────────────────────
export const markAsRead = async (req, res) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const notification = await prisma.notification.findFirst({
      where: { id: parseInt(id), userId },
    });
    if (!notification) return res.status(404).json({ message: 'Notification not found' });

    await prisma.notification.update({
      where: { id: parseInt(id) },
      data: { isRead: true },
    });

    res.json({ success: true });
  } catch (error) {
    console.error('markAsRead error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Mark all as read ─────────────────────────────────────────────────────────
export const markAllAsRead = async (req, res) => {
  try {
    const userId = req.user.id;

    await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });

    res.json({ success: true });
  } catch (error) {
    console.error('markAllAsRead error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Delete notification ──────────────────────────────────────────────────────
export const deleteNotification = async (req, res) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const notification = await prisma.notification.findFirst({
      where: { id: parseInt(id), userId },
    });
    if (!notification) return res.status(404).json({ message: 'Notification not found' });

    await prisma.notification.delete({ where: { id: parseInt(id) } });

    res.json({ success: true });
  } catch (error) {
    console.error('deleteNotification error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};