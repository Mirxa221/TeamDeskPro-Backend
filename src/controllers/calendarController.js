import prisma from '../lib/prisma.js';
/**
 * Get tasks for calendar view
 * - Staff: Sirf apne assigned tasks
 * - Manager/CEO: Sab tasks + filter by user
 */
const getCalendarTasks = async (req, res) => {
  try {
    const { role, id: userId, organizationId } = req.user;
    const { assignedToId, startDate, endDate } = req.query;

    let where = {
      organizationId: parseInt(organizationId),
      deadline: {},
    };

    // Role-based filtering
    if (role === 'STAFF') {
      where.assignedToId = userId;
    } else if ((role === 'MANAGER' || role === 'CEO') && assignedToId) {
      where.assignedToId = parseInt(assignedToId);
    }

    // Date range filter
    if (startDate) {
      where.deadline.gte = new Date(startDate);
    }
    if (endDate) {
      where.deadline.lte = new Date(endDate);
    }

    const tasks = await prisma.task.findMany({
      where,
      include: {
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        department: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        deadline: 'asc',
      },
    });

    res.json({
      success: true,
      tasks,
      total: tasks.length,
    });
  } catch (error) {
    console.error('Error fetching calendar tasks:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch calendar tasks',
      error: error.message,
    });
  }
};

/**
 * Get user's personal reminders
 */
const getReminders = async (req, res) => {
  try {
    const { id: userId, organizationId } = req.user;

    const reminders = await prisma.calendarReminder.findMany({
      where: {
        userId,
        organizationId: parseInt(organizationId),
      },
      orderBy: {
        startDate: 'asc',
      },
    });

    res.json({
      success: true,
      reminders,
      total: reminders.length,
    });
  } catch (error) {
    console.error('Error fetching reminders:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch reminders',
      error: error.message,
    });
  }
};

/**
 * Create a new personal reminder
 */
const createReminder = async (req, res) => {
  try {
    const { id: userId, organizationId } = req.user;
    const { title, description, startDate, endDate, isAllDay, color } = req.body;

    // Validate required fields
    if (!title || !startDate) {
      return res.status(400).json({
        success: false,
        message: 'Title and start date are required',
      });
    }

    const reminder = await prisma.calendarReminder.create({
      data: {
        userId,
        organizationId: parseInt(organizationId),
        title,
        description: description || null,
        startDate: new Date(startDate),
        endDate: endDate ? new Date(endDate) : null,
        isAllDay: isAllDay || false,
        color: color || '#4F46E5', // Default color
        type: 'CUSTOM',
      },
    });

    res.status(201).json({
      success: true,
      message: 'Reminder created successfully',
      reminder,
    });
  } catch (error) {
    console.error('Error creating reminder:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create reminder',
      error: error.message,
    });
  }
};

/**
 * Update a personal reminder
 */
const updateReminder = async (req, res) => {
  try {
    const { id: userId } = req.user;
    const { reminderId } = req.params;
    const { title, description, startDate, endDate, isAllDay, color } = req.body;

    // Check ownership
    const existingReminder = await prisma.calendarReminder.findUnique({
      where: { id: reminderId },
    });

    if (!existingReminder) {
      return res.status(404).json({
        success: false,
        message: 'Reminder not found',
      });
    }

    if (existingReminder.userId !== userId) {
      return res.status(403).json({
        success: false,
        message: 'You can only edit your own reminders',
      });
    }

    const reminder = await prisma.calendarReminder.update({
      where: { id: reminderId },
      data: {
        title: title !== undefined ? title : existingReminder.title,
        description: description !== undefined ? description : existingReminder.description,
        startDate: startDate ? new Date(startDate) : existingReminder.startDate,
        endDate: endDate ? new Date(endDate) : existingReminder.endDate,
        isAllDay: isAllDay !== undefined ? isAllDay : existingReminder.isAllDay,
        color: color || existingReminder.color,
      },
    });

    res.json({
      success: true,
      message: 'Reminder updated successfully',
      reminder,
    });
  } catch (error) {
    console.error('Error updating reminder:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update reminder',
      error: error.message,
    });
  }
};

/**
 * Delete a personal reminder
 */
const deleteReminder = async (req, res) => {
  try {
    const { id: userId } = req.user;
    const { reminderId } = req.params;

    // Check ownership
    const existingReminder = await prisma.calendarReminder.findUnique({
      where: { id: reminderId },
    });

    if (!existingReminder) {
      return res.status(404).json({
        success: false,
        message: 'Reminder not found',
      });
    }

    if (existingReminder.userId !== userId) {
      return res.status(403).json({
        success: false,
        message: 'You can only delete your own reminders',
      });
    }

    await prisma.calendarReminder.delete({
      where: { id: reminderId },
    });

    res.json({
      success: true,
      message: 'Reminder deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting reminder:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete reminder',
      error: error.message,
    });
  }
};

const getCalendarEvents = async (req, res) => {
  try {
    const { role, id: userId, organizationId } = req.user;
    const { startDate, endDate, assignedToId } = req.query;

    let taskWhere = { organizationId: parseInt(organizationId) };

    // ✅ CEO ke liye: Sirf reminders, koi tasks nahi
    if (role === 'CEO') {
      const reminders = await prisma.calendarReminder.findMany({
        where: {
          userId, // Sirf CEO ke apne reminders
          organizationId: parseInt(organizationId),
        },
      });

      const reminderEvents = reminders.map(reminder => ({
        id: `reminder-${reminder.id}`,
        title: reminder.title,
        start: reminder.startDate.toISOString().split('T')[0],
        end: reminder.endDate ? reminder.endDate.toISOString().split('T')[0] : undefined,
        allDay: reminder.isAllDay,
        backgroundColor: reminder.color || '#7C3AED',
        borderColor: reminder.color || '#7C3AED',
        textColor: '#ffffff',
        extendedProps: {
          reminderId: reminder.id,
          description: reminder.description,
          isAllDay: reminder.isAllDay,
        },
      }));

      console.log('📅 CEO Calendar events (reminders only):', reminderEvents.length);
      return res.json({ success: true, events: reminderEvents, total: reminderEvents.length });
    }

    // Staff aur Manager ke liye pehle jaisa hi rahega
    if (role === 'STAFF') {
      taskWhere.assignedToId = userId;
    } else if (role === 'MANAGER' && assignedToId) {
      taskWhere.assignedToId = parseInt(assignedToId);
    }

    const tasks = await prisma.task.findMany({
      where: taskWhere,
      include: {
        assignedTo: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
      },
    });

    const reminders = await prisma.calendarReminder.findMany({
      where: { userId, organizationId: parseInt(organizationId) },
    });

    const taskEvents = tasks
      .filter(task => task.deadline)
      .map(task => ({
        id: `task-${task.id}`,
        title: task.title,
        start: task.deadline.toISOString().split('T')[0],
        allDay: true,
        backgroundColor: getPriorityColor(task.priority),
        borderColor: getPriorityColor(task.priority),
        textColor: '#ffffff',
        extendedProps: {
          taskId: task.id,
          status: task.status,
          priority: task.priority,
          assignedTo: task.assignedTo,
          department: task.department,
          description: task.description,
        },
      }));

    const reminderEvents = reminders.map(reminder => ({
      id: `reminder-${reminder.id}`,
      title: reminder.title,
      start: reminder.startDate.toISOString().split('T')[0],
      end: reminder.endDate ? reminder.endDate.toISOString().split('T')[0] : undefined,
      allDay: reminder.isAllDay,
      backgroundColor: reminder.color || '#7C3AED',
      borderColor: reminder.color || '#7C3AED',
      textColor: '#ffffff',
      extendedProps: {
        reminderId: reminder.id,
        description: reminder.description,
        isAllDay: reminder.isAllDay,
      },
    }));

    const events = [...taskEvents, ...reminderEvents];
    console.log('📅 Calendar events:', events.length, 'tasks:', taskEvents.length, 'reminders:', reminderEvents.length);

    res.json({ success: true, events, total: events.length });
  } catch (error) {
    console.error('Calendar events error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Helper function
function getPriorityColor(priority) {
  const colors = {
    URGENT: '#EF4444',  // Red
    HIGH: '#F97316',    // Orange
    MEDIUM: '#EAB308',  // Yellow
    LOW: '#22C55E',     // Green
  };
  return colors[priority] || colors.MEDIUM;
}

export {
  getCalendarTasks,
  getReminders,
  createReminder,
  updateReminder,
  deleteReminder,
  getCalendarEvents,
};