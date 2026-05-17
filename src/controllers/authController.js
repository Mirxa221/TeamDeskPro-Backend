// src/controllers/authController.js
import prisma from '../lib/prisma.js';
import bcrypt from 'bcryptjs';
import generateToken from '../utils/generateToken.js';
import { queueOTPEmail, queueWelcomeEmail, queueOrgCreatedEmail } from '../utils/emailQueue.js';

// ─── Validators ───────────────────────────────────────────────────────────────
const validateEmail    = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const validatePassword = (p) => p.length >= 6;
const validateName     = (n) => n && n.trim().length >= 2;
const validatePhone    = (p) => {
  if (!p) return true;
  return /^\d{10,15}$/.test(String(p).replace(/[\s\-\(\)\+]/g, ''));
};
const generateOTP = () => Math.floor(100000 + Math.random() * 900000).toString();

// ─── REGISTER ─────────────────────────────────────────────────────────────────
export const register = async (req, res) => {
  try {
    const { name, email, password, phone, location } = req.body;

    if (!name || !email || !password)
      return res.status(400).json({ message: 'Please provide name, email and password' });
    if (!validateName(name))
      return res.status(400).json({ message: 'Name must be at least 2 characters' });
    if (!validateEmail(email))
      return res.status(400).json({ message: 'Invalid email address' });
    if (!validatePassword(password))
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    if (!validatePhone(phone))
      return res.status(400).json({ message: 'Phone must be 10-15 digits' });

    const userExists = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (userExists) return res.status(400).json({ message: 'User already exists' });

    const hashedPassword = await bcrypt.hash(password, 10);
    const otp            = generateOTP();
    const otpExpires     = new Date(Date.now() + 10 * 60 * 1000);

    const user = await prisma.user.create({
      data: {
        name:         name.trim(),
        email:        email.toLowerCase(),
        password:     hashedPassword,
        role:         'CEO',
        phone:        phone ? String(phone) : null,
        location:     location?.trim() || null,
        otp,
        otpExpires,
        isVerified:   false,
        organizationId: null,
      },
      select: { id: true, name: true, email: true, role: true, isVerified: true, createdAt: true },
    });

    await queueOTPEmail(user.email, otp, user.name);

    res.status(201).json({
      success: true,
      message: 'Registration successful. Please verify your email with the OTP sent.',
      user,
    });
  } catch (error) {
    console.error('register error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── LOGIN ────────────────────────────────────────────────────────────────────
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password)
      return res.status(400).json({ message: 'Email and password required' });
    if (!validateEmail(email))
      return res.status(400).json({ message: 'Invalid email address' });

    const user = await prisma.user.findUnique({ 
      where: { email: email.toLowerCase() },
      include: {
        organization: {
          select: { id: true, name: true, slug: true }
        }
      }
    });
    
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });

    if (!user.isVerified) {
      const otp = generateOTP();
      await prisma.user.update({
        where: { id: user.id },
        data: { otp, otpExpires: new Date(Date.now() + 10 * 60 * 1000) },
      });
      await queueOTPEmail(user.email, otp, user.name);
      return res.status(401).json({
        message: 'Email not verified. A new OTP has been sent.',
        requiresVerification: true,
        email: user.email,
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ message: 'Invalid credentials' });

    const token = generateToken(user.id, user.email, user.role);

    res.json({
      success: true,
      user: {
        id:             user.id,
        name:           user.name,
        email:          user.email,
        role:           user.role,        
        organizationId: user.organizationId,
        organization:   user.organization,
        isVerified:     user.isVerified,
      },
      token,
    });
  } catch (error) {
    console.error('login error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── CHANGE PASSWORD ──────────────────────────────────────────────────────────
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword)
      return res.status(400).json({ message: 'Provide current and new password' });
    if (!validatePassword(newPassword))
      return res.status(400).json({ message: 'New password must be at least 6 characters' });

    const user    = await prisma.user.findUnique({ where: { id: req.user.id } });
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return res.status(401).json({ message: 'Current password is incorrect' });

    await prisma.user.update({
      where: { id: req.user.id },
      data:  { password: await bcrypt.hash(newPassword, 10) },
    });

    res.json({ success: true, message: 'Password changed successfully' });
  } catch (error) {
    console.error('changePassword error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── SEND OTP ─────────────────────────────────────────────────────────────────
export const sendOTP = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || !validateEmail(email))
      return res.status(400).json({ message: 'Valid email required' });

    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) return res.status(404).json({ message: 'User not found' });

    const otp = generateOTP();
    await prisma.user.update({
      where: { id: user.id },
      data:  { otp, otpExpires: new Date(Date.now() + 10 * 60 * 1000) },
    });
    await queueOTPEmail(user.email, otp, user.name);

    res.json({ success: true, message: 'OTP sent to your email' });
  } catch (error) {
    console.error('sendOTP error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── VERIFY OTP ───────────────────────────────────────────────────────────────
export const verifyOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) return res.status(400).json({ message: 'Email and OTP required' });

    const user = await prisma.user.findFirst({
      where: { email: email.toLowerCase(), otp, otpExpires: { gt: new Date() } },
      include: {
        organization: {
          select: { id: true, name: true, slug: true }
        }
      }
    });
    
    if (!user) return res.status(400).json({ message: 'Invalid or expired OTP' });

    await prisma.user.update({
      where: { id: user.id },
      data:  { otp: null, otpExpires: null, isVerified: true },
    });

    await queueWelcomeEmail(user.name, user.email);
    const token = generateToken(user.id, user.email, user.role);

    res.json({
      success: true,
      message: 'Email verified successfully',
      token,
      user: {
        id:             user.id,
        name:           user.name,
        email:          user.email,
        role:           user.role,
        organizationId: user.organizationId,
        organization:   user.organization,
        isVerified:     true,
      },
    });
  } catch (error) {
    console.error('verifyOTP error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── RESEND OTP ───────────────────────────────────────────────────────────────
export const resendOTP = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: 'Email required' });

    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) return res.status(404).json({ message: 'User not found' });

    const otp = generateOTP();
    await prisma.user.update({
      where: { id: user.id },
      data:  { otp, otpExpires: new Date(Date.now() + 10 * 60 * 1000) },
    });
    await queueOTPEmail(user.email, otp, user.name);

    res.json({ success: true, message: 'New OTP sent to your email' });
  } catch (error) {
    console.error('resendOTP error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── GET ME ───────────────────────────────────────────────────────────────────
export const getMe = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where:  { id: req.user.id },
      select: {
        id: true, name: true, email: true, role: true,
        phone: true, location: true,
        organizationId: true, isVerified: true, createdAt: true,
        organization: { 
          select: { id: true, name: true, slug: true } 
        },
      },
    });
    res.json({ success: true, user });
  } catch (error) {
    console.error('getMe error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};


// Add this to authController.js

export const resetPassword = async (req, res) => {
  try {
    const { email, newPassword } = req.body;
    
    if (!email || !newPassword) {
      return res.status(400).json({ message: 'Email, OTP and new password required' });
    }
    if (!validatePassword(newPassword)) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    const user = await prisma.user.findFirst({
      where: { 
        email: email.toLowerCase(), 
        isVerified: true 
      },
    });
    
    if (!user) {
      return res.status(400).json({ message: 'Invalid or expired OTP' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    
    await prisma.user.update({
      where: { id: user.id },
      data: { 
        password: hashedPassword,
      },
    });

    res.json({ success: true, message: 'Password reset successfully' });
  } catch (error) {
    console.error('resetPassword error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};