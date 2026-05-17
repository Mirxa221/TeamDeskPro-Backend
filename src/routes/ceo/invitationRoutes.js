// src/routes/ceo/invitationRoutes.js
import express from 'express';
import {
  sendInvitation,
  verifyInvitation,
  acceptInvitation,
  getInvitations,
  cancelInvitation,
  resendInvitation,
} from '../../controllers/ceo/invitationController.js';
import { protect, requireOrg } from '../../middleware/authMiddleware.js';

const router = express.Router();

router.get('/verify/:token', verifyInvitation);
router.use(protect);
router.post('/accept', acceptInvitation);
router.use(requireOrg);
router.post('/send', sendInvitation);
router.get('/', getInvitations);
router.delete('/:id', cancelInvitation);
router.post('/:id/resend', resendInvitation);

export default router;
