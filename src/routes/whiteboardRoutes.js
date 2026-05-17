import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
  getWhiteboards,
  getWhiteboard,
  createWhiteboard,
  updateWhiteboard,
  deleteWhiteboard,
  addCollaborator,
  removeCollaborator,
  getWhiteboardHistory,
  toggleStarWhiteboard
} from '../controllers/whiteboardController.js';

const router = express.Router();

router.use(protect);

router.get('/', getWhiteboards);
router.get('/:id', getWhiteboard);
router.post('/', createWhiteboard);
router.put('/:id', updateWhiteboard);
router.delete('/:id', deleteWhiteboard);
router.post('/:id/collaborators', addCollaborator);
router.delete('/:id/collaborators/:userId', removeCollaborator);
router.get('/:id/history', getWhiteboardHistory);
router.patch('/:id/star', toggleStarWhiteboard);

export default router;