import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
  getCalendarTasks,
  getReminders,
  createReminder,
  updateReminder,
  deleteReminder,
  getCalendarEvents,
} from '../controllers/calendarController.js';

const router = express.Router();

router.use(protect);

router.get('/events', getCalendarEvents);
router.get('/tasks', getCalendarTasks);
router.get('/reminders', getReminders);
router.post('/reminders', createReminder);
router.put('/reminders/:reminderId', updateReminder);
router.delete('/reminders/:reminderId', deleteReminder);

export default router;