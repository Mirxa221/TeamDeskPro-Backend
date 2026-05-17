import express from 'express';
import {
  getMyTasks,
  updateMyTaskStatus,
  getComments,
  addComment,
} from '../../controllers/staff/taskController.js';
import { protect, requireOrg } from '../../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect, requireOrg);

router.get('/',              getMyTasks);          
router.patch('/:id/status',  updateMyTaskStatus); 

router.get('/:id/comments',  getComments);
router.post('/:id/comments', addComment);

export default router;