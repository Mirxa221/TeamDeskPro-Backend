import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
  getChats,
  getMessages,
  createDirectChat,
  createGroupChat,
  togglePinChat,
  toggleMuteChat,
  uploadFile,
  getPinnedMessages,
  generateAISummary,
  getOrgMembers,
  upload,
  deleteChat,
  hardDeleteMessage,
  softDeleteMessage,
  getChatMembers,
} from '../controllers/chatController.js';

const router = express.Router();

router.use(protect);

router.get('/', getChats);
router.post('/direct', createDirectChat);
router.post('/group', createGroupChat);
router.get('/members', getOrgMembers);
router.post('/upload', upload.single('file'), uploadFile);

router.get('/:chatId/messages', getMessages);
router.get('/:chatId/pinned', getPinnedMessages);
router.patch('/:chatId/pin', togglePinChat);
router.patch('/:chatId/mute', toggleMuteChat);
router.get('/:chatId/summary', generateAISummary);
router.get('/:chatId/members', getChatMembers);
router.delete('/:chatId', deleteChat);
router.delete('/:chatId/messages/:messageId', hardDeleteMessage);
router.post('/:chatId/messages/:messageId/soft-delete', softDeleteMessage);

export default router;