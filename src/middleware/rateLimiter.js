import rateLimit from 'express-rate-limit';

export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, 
  max: 100, 
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes'
  },
  standardHeaders: true, 
  legacyHeaders: false,  
  skipSuccessfulRequests: false, 
});


export const authLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 5, 
  message: {
    success: false,
    message: 'Too many login attempts, please try again after 5 minutes'
  },
  skipSuccessfulRequests: true, 
});


export const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, 
  max: 3, 
  message: {
    success: false,
    message: 'Too many password reset attempts, please try again after 1 hour'
  },
});