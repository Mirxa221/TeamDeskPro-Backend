import prisma from '../../lib/prisma.js';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createNotification } from '../notificationController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = 'uploads/tasks';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});

export const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type'));
    }
  }
});

const getDeptRole = async (userId, departmentId) => {
  const member = await prisma.departmentMember.findUnique({
    where: { userId_departmentId: { userId, departmentId } },
  });
  return member?.role || null;
};

export const getTasks = async (req, res) => {
  try {
    const { id: userId, organizationId, role } = req.user;
    const { departmentId, status, priority, assignedToId } = req.query;

    let where = { organizationId };

    if (departmentId) where.departmentId = parseInt(departmentId);
    if (status)       where.status       = status;
    if (priority)     where.priority     = priority;

    if (role !== 'CEO') {
      const memberships    = await prisma.departmentMember.findMany({ where: { userId } });
      const deptIds        = memberships.map(m => m.departmentId);
      const managerDeptIds = memberships.filter(m => m.role === 'MANAGER').map(m => m.departmentId);

      if (departmentId) {
        const targetId = parseInt(departmentId);
        // Must be a member of the requested dept
        if (!deptIds.includes(targetId))
          return res.status(403).json({ message: 'Access denied to this department' });

        // Staff: only own assigned tasks
        if (!managerDeptIds.includes(targetId))
          where.assignedToId = userId;
      } else {
        // No dept filter — managers see their depts, staff see own tasks
        where.OR = [
          { departmentId: { in: managerDeptIds } },
          { assignedToId: userId },
        ];
      }
    }

    // Allow filtering by assignee (CEO/MANAGER only useful)
    if (assignedToId) where.assignedToId = parseInt(assignedToId);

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

  res.json({ success: true, tasks });
  } catch (error) {
    console.error('getTasks error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── CREATE TASK ──────────────────────────────────────────────────────────────
// CEO or dept MANAGER
export const createTask = async (req, res) => {
  try {
    const { title, description, priority, deadline, estimatedHours, tags, assignedToId, departmentId } = req.body;
    const { id: createdById, organizationId, role } = req.user;

    if (!title)        return res.status(400).json({ message: 'Title is required' });
    if (!departmentId) return res.status(400).json({ message: 'departmentId is required' });

    // Dept must belong to org
    const dept = await prisma.department.findFirst({
      where: { id: parseInt(departmentId), organizationId },
    });
    if (!dept) return res.status(404).json({ message: 'Department not found' });

    // Must be CEO or MANAGER in this dept
    if (role !== 'CEO') {
      const deptRole = await getDeptRole(createdById, parseInt(departmentId));
      if (deptRole !== 'MANAGER')
        return res.status(403).json({ message: 'Only Managers can create tasks' });
    }

    // Assignee must be a member of the same dept
    if (assignedToId) {
      const assigneeMember = await prisma.departmentMember.findUnique({
        where: { userId_departmentId: { userId: parseInt(assignedToId), departmentId: parseInt(departmentId) } },
      });
      if (!assigneeMember)
        return res.status(400).json({ message: 'Assigned user is not a member of this department' });
    }

   const task = await prisma.task.create({
  data: {
    title,
    description:    description   || null,
    priority:       priority      || 'MEDIUM',
    deadline:       deadline      ? new Date(deadline) : null,
    estimatedHours: estimatedHours ? parseInt(estimatedHours) : null,
    organizationId,
    departmentId:   parseInt(departmentId),
    createdById,
    assignedToId:   assignedToId  ? parseInt(assignedToId) : null,
  },
      include: {
        createdBy:  { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
      },
    });
if (assignedToId) {
  await createNotification({
    userId: parseInt(assignedToId), title: 'New Task Assigned',
    message: `You have been assigned: "${title}"`, type: 'TASK_ASSIGNED',
    referenceId: task.id, referenceType: 'task', organizationId, io: req.io,
  });
}
    res.status(201).json({
      success: true,
      task: { ...task },
    });
  } catch (error) {
    console.error('createTask error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── UPDATE TASK ──────────────────────────────────────────────────────────────
// CEO or dept MANAGER
export const updateTask = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, priority, deadline, estimatedHours, actualHours, tags, assignedToId } = req.body;
    const { id: userId, organizationId, role } = req.user;

    const task = await prisma.task.findFirst({ where: { id: parseInt(id), organizationId } });
    if (!task) return res.status(404).json({ message: 'Task not found' });

    if (role !== 'CEO') {
      const deptRole = await getDeptRole(userId, task.departmentId);
      if (deptRole !== 'MANAGER')
        return res.status(403).json({ message: 'Only Managers can update tasks' });
    }

    // New assignee must belong to same dept
    if (assignedToId) {
      const assigneeMember = await prisma.departmentMember.findUnique({
        where: { userId_departmentId: { userId: parseInt(assignedToId), departmentId: task.departmentId } },
      });
      if (!assigneeMember)
        return res.status(400).json({ message: 'Assigned user is not a member of this department' });
    }

    const updated = await prisma.task.update({
      where: { id: parseInt(id) },
      data: {
        ...(title          !== undefined && { title }),
        ...(description    !== undefined && { description }),
        ...(priority       !== undefined && { priority }),
        ...(deadline       !== undefined && { deadline: deadline ? new Date(deadline) : null }),
        ...(estimatedHours !== undefined && { estimatedHours: parseInt(estimatedHours) }),
        ...(actualHours    !== undefined && { actualHours:    parseInt(actualHours) }),
        ...(assignedToId   !== undefined && { assignedToId: assignedToId ? parseInt(assignedToId) : null }),
      },
      include: {
        createdBy:  { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
      },
    });

   res.json({ success: true, task: { ...updated } });
  } catch (error) {
    console.error('updateTask error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── UPDATE TASK STATUS ───────────────────────────────────────────────────────
// CEO → any task
// MANAGER    → any task in their dept
// STAFF      → only their own assigned task
export const updateTaskStatus = async (req, res) => {
  try {
    const { id }     = req.params;
    const { status } = req.body;
    const { id: userId, organizationId, role } = req.user;

    const validStatuses = ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'];
    if (!validStatuses.includes(status))
      return res.status(400).json({ message: `status must be one of: ${validStatuses.join(', ')}` });

    const task = await prisma.task.findFirst({ where: { id: parseInt(id), organizationId } });
    if (!task) return res.status(404).json({ message: 'Task not found' });

    if (role !== 'CEO') {
      const deptRole = await getDeptRole(userId, task.departmentId);
      if (!deptRole)
        return res.status(403).json({ message: 'You are not a member of this department' });
      // STAFF can only update their own assigned task
      if (deptRole === 'STAFF' && task.assignedToId !== userId)
        return res.status(403).json({ message: 'You can only update the status of your own tasks' });
    }

    const updated = await prisma.task.update({
      where: { id: parseInt(id) },
      data:  { status },
    });

    res.json({ success: true, task: updated });
  } catch (error) {
    console.error('updateTaskStatus error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── DELETE TASK ──────────────────────────────────────────────────────────────
// CEO or dept MANAGER
export const deleteTask = async (req, res) => {
  try {
    const { id } = req.params;
    const { id: userId, organizationId, role } = req.user;

    const task = await prisma.task.findFirst({ where: { id: parseInt(id), organizationId } });
    if (!task) return res.status(404).json({ message: 'Task not found' });

    if (role !== 'CEO') {
      const deptRole = await getDeptRole(userId, task.departmentId);
      if (deptRole !== 'MANAGER')
        return res.status(403).json({ message: 'Only Managers can delete tasks' });
    }

    await prisma.task.delete({ where: { id: parseInt(id) } });

    res.json({ success: true, message: 'Task deleted' });
  } catch (error) {
    console.error('deleteTask error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── ADD COMMENT ──────────────────────────────────────────────────────────────
// Any org member who is in the same dept
export const addComment = async (req, res) => {
  try {
    const { id }      = req.params;
    const { content } = req.body;
    const { id: userId, organizationId } = req.user;

    if (!content?.trim())
      return res.status(400).json({ message: 'Comment content required' });

    const task = await prisma.task.findFirst({ where: { id: parseInt(id), organizationId } });
    if (!task) return res.status(404).json({ message: 'Task not found' });

    const comment = await prisma.taskComment.create({
      data:    { content, taskId: parseInt(id), userId },
      include: { user: { select: { id: true, name: true } } },
    });
if (comment) {
  const t = await prisma.task.findUnique({ where: { id: parseInt(id) } });
  const users = [t.createdById];
  if (t.assignedToId && t.assignedToId !== t.createdById) users.push(t.assignedToId);
  for (const uid of users) {
    if (uid !== userId) {
      await createNotification({
        userId: uid, title: 'New Comment',
        message: `${req.user.name} commented on: "${t.title}"`, type: 'TASK_COMMENT',
        referenceId: t.id, referenceType: 'task', organizationId, io: req.io,
      });
    }
  }
}
    res.status(201).json({ success: true, comment });
  } catch (error) {
    console.error('addComment error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── GET COMMENTS ─────────────────────────────────────────────────────────────
export const getComments = async (req, res) => {
  try {
    const { id }            = req.params;
    const { organizationId } = req.user;

    const task = await prisma.task.findFirst({ where: { id: parseInt(id), organizationId } });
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


export const uploadAttachment = async (req, res) => {
  try {
    const { id } = req.params;
    const { id: userId, organizationId, role } = req.user;
    const file = req.file;

    if (!file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    // Verify task exists and user has permission
    const task = await prisma.task.findFirst({
      where: { id: parseInt(id), organizationId }
    });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    // Only CEO or Manager can upload
    if (role !== 'CEO' && role !== 'MANAGER') {
      return res.status(403).json({ message: 'Only managers can upload files' });
    }

    const attachment = await prisma.taskAttachment.create({
      data: {
        taskId: parseInt(id),
        fileName: file.originalname,
        fileUrl: `/uploads/tasks/${file.filename}`,
        fileSize: file.size,
        fileType: file.mimetype,
        uploadedById: userId
      }
    });

    res.status(201).json({ success: true, attachment });
  } catch (error) {
    console.error('uploadAttachment error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── GET ATTACHMENTS ──────────────────────────────────────────────────────────
export const getAttachments = async (req, res) => {
  try {
    const { id } = req.params;
    const { organizationId } = req.user;

    const task = await prisma.task.findFirst({
      where: { id: parseInt(id), organizationId }
    });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const attachments = await prisma.taskAttachment.findMany({
      where: { taskId: parseInt(id) },
      include: {
        uploadedBy: { select: { id: true, name: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json({ success: true, attachments });
  } catch (error) {
    console.error('getAttachments error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── DELETE ATTACHMENT ────────────────────────────────────────────────────────
export const deleteAttachment = async (req, res) => {
  try {
    const { id, attachmentId } = req.params;
    const { organizationId, role } = req.user;

    const attachment = await prisma.taskAttachment.findFirst({
      where: { 
        id: parseInt(attachmentId),
        task: { id: parseInt(id), organizationId }
      }
    });

    if (!attachment) {
      return res.status(404).json({ message: 'Attachment not found' });
    }

    if (role !== 'CEO' && role !== 'MANAGER') {
      return res.status(403).json({ message: 'Only managers can delete files' });
    }

    // Delete physical file
    const filePath = path.join(process.cwd(), attachment.fileUrl);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    await prisma.taskAttachment.delete({
      where: { id: parseInt(attachmentId) }
    });

    res.json({ success: true, message: 'Attachment deleted' });
  } catch (error) {
    console.error('deleteAttachment error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── DOWNLOAD ATTACHMENT ──────────────────────────────────────────────────────
export const downloadAttachment = async (req, res) => {
  try {
    const { id, attachmentId } = req.params;
    const { organizationId, role, id: userId } = req.user;

    const task = await prisma.task.findFirst({
      where: { id: parseInt(id), organizationId }
    });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    // Staff can only download if task is assigned to them
    if (role === 'STAFF' && task.assignedToId !== userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const attachment = await prisma.taskAttachment.findFirst({
      where: { 
        id: parseInt(attachmentId),
        taskId: parseInt(id)
      }
    });

    if (!attachment) {
      return res.status(404).json({ message: 'Attachment not found' });
    }

    const filePath = path.join(process.cwd(), attachment.fileUrl);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'File not found' });
    }

    res.download(filePath, attachment.fileName);
  } catch (error) {
    console.error('downloadAttachment error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
