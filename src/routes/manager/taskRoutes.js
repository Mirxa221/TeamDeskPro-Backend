// src/routes/manager/taskRoutes.js
// Shared task routes — role enforcement is done inside each controller function.
// CEO / dept MANAGER: full CRUD
// STAFF: GET (own tasks), PATCH status (own tasks), GET/POST comments
import express from 'express';
import {
  getTasks,
  createTask,
  updateTask,
  updateTaskStatus,
  deleteTask,
  addComment,
  getComments,
} from '../../controllers/manager/taskController.js';
import { protect, requireOrg } from '../../middleware/authMiddleware.js';
import { upload, uploadAttachment, getAttachments, deleteAttachment, downloadAttachment } from '../../controllers/manager/taskController.js';

const router = express.Router();

// All task routes require auth + org membership
router.use(protect, requireOrg);

router.get('/',               getTasks);
router.post('/',              createTask);          // CEO or dept MANAGER
router.put('/:id',            updateTask);          // CEO or dept MANAGER
router.patch('/:id/status',   updateTaskStatus);    // all (role-filtered inside)
router.delete('/:id',         deleteTask);          // CEO or dept MANAGER

router.get('/:id/comments',   getComments);
router.post('/:id/comments',  addComment);
router.post('/:id/attachments', upload.single('file'), uploadAttachment);
router.get('/:id/attachments', getAttachments);
router.delete('/:id/attachments/:attachmentId', deleteAttachment);
router.get('/:id/attachments/:attachmentId/download', downloadAttachment);
export default router;