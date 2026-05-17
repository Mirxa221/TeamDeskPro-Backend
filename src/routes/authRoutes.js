// src/routes/authRoutes.js
import express from 'express';
import {
  register, login, changePassword,
  sendOTP, verifyOTP, resendOTP, getMe,resetPassword,
} from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

// Public routes
router.post('/register',     register);
router.post('/login',       authLimiter, login);
router.post('/send-otp',    authLimiter, sendOTP);
router.post('/verify-otp',  authLimiter, verifyOTP);
router.post('/resend-otp',  authLimiter, resendOTP);
router.post('/reset-password', authLimiter, resetPassword);
// Protected routes
router.get('/me',           protect, getMe);
router.post('/change-password', protect, changePassword);

export default router;