// src/controllers/staff/taskController.js
// Staff-only task operations.
// These re-use the same DB queries but enforce strict staff-level access.
import prisma from '../../lib/prisma.js';
import { createNotification } from '../notificationController.js';
// ─── GET MY ASSIGNED TASKS ────────────────────────────────────────────────────
export const getMyTasks = async (req, res) => {
  try {
    const { id: userId, organizationId } = req.user;
    const { status, priority }           = req.query;

    const where = {
      organizationId,
      assignedToId: userId,          // STAFF only sees their own tasks
      ...(status   && { status }),
      ...(priority && { priority }),
    };

    const tasks = await prisma.task.findMany({
      where,
      include: {
        createdBy:  { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
        _count:     { select: { comments: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const parsed = tasks.map(t => ({ ...t, tags: t.tags ? JSON.parse(t.tags) : [] }));
    res.json({ success: true, tasks: parsed });
  } catch (error) {
    console.error('getMyTasks error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── UPDATE MY TASK STATUS ────────────────────────────────────────────────────
export const updateMyTaskStatus = async (req, res) => {
  try {
    const { id }     = req.params;
    const { status } = req.body;
    const { id: userId, organizationId } = req.user;

    const validStatuses = ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'];
    if (!validStatuses.includes(status))
      return res.status(400).json({ message: `status must be one of: ${validStatuses.join(', ')}` });

    const task = await prisma.task.findFirst({ where: { id: parseInt(id), organizationId } });
    if (!task) return res.status(404).json({ message: 'Task not found' });

    // Staff can ONLY update their own assigned task
    if (task.assignedToId !== userId)
      return res.status(403).json({ message: 'You can only update the status of your own tasks' });

    const updated = await prisma.task.update({
      where: { id: parseInt(id) },
      data:  { status },
    });
const t = await prisma.task.findFirst({ where: { id: parseInt(id), organizationId } });
if (t && t.createdById !== userId) {
  await createNotification({
    userId: t.createdById, title: 'Task Status Updated',
    message: `${req.user.name} moved "${t.title}" to ${status}`, type: 'TASK_STATUS',
    referenceId: t.id, referenceType: 'task', organizationId, io: req.io,
  });
}
    res.json({ success: true, task: updated });
  } catch (error) {
    console.error('updateMyTaskStatus error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── GET COMMENTS ─────────────────────────────────────────────────────────────
export const getComments = async (req, res) => {
  try {
    const { id }            = req.params;
    const { id: userId, organizationId } = req.user;

    // Make sure the task belongs to the org and is assigned to this user
    const task = await prisma.task.findFirst({
      where: { id: parseInt(id), organizationId, assignedToId: userId },
    });
    if (!task) return res.status(404).json({ message: 'Task not found' });

    const comments = await prisma.taskComment.findMany({
      where:   { taskId: parseInt(id) },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });

    res.json({ success: true, comments });
  } catch (error) {
    console.error('getComments error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── ADD COMMENT ──────────────────────────────────────────────────────────────
export const addComment = async (req, res) => {
  try {
    const { id }      = req.params;
    const { content } = req.body;
    const { id: userId, organizationId } = req.user;

    if (!content?.trim())
      return res.status(400).json({ message: 'Comment content required' });

    const task = await prisma.task.findFirst({
      where: { id: parseInt(id), organizationId, assignedToId: userId },
    });
    if (!task) return res.status(404).json({ message: 'Task not found' });

    const comment = await prisma.taskComment.create({
      data:    { content, taskId: parseInt(id), userId },
      include: { user: { select: { id: true, name: true } } },
    });

    res.status(201).json({ success: true, comment });
  } catch (error) {
    console.error('addComment error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};