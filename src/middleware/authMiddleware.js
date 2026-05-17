// src/middleware/authMiddleware.js
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';

export const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        organizationId: true,
        isVerified: true
      }
    });

    if (!user) return res.status(401).json({ message: 'User not found' });

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

// Role based authorization
export const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({
      message: `Role ${req.user.role} is not authorized to access this route`
    });
  }
  next();
};

// Manager only middleware
export const requireManager = (req, res, next) => {
  if (req.user.role !== 'MANAGER') {
    return res.status(403).json({
      message: 'Only managers can access this resource'
    });
  }
  next();
};

export const requireCEO = (req, res, next) => {
  if (req.user.role !== 'CEO') {
    return res.status(403).json({
      message: 'Only CEOs can access this resource'
    });
  }
  next();
};

// Staff only middleware
export const requireStaff = (req, res, next) => {
  if (req.user.role !== 'STAFF') {
    return res.status(403).json({
      message: 'Only staff can access this resource'
    });
  }
  next();
};

// Check if user belongs to an organization
export const requireOrg = (req, res, next) => {
  if (!req.user.organizationId) {
    return res.status(403).json({
      message: 'You must belong to an organization to access this resource'
    });
  }
  next();
};

// Check if user belongs to specific organization (for tenant isolation)
export const requireOrgAccess = (req, res, next) => {
  const orgId = parseInt(req.params.orgId || req.body.organizationId);
  
  if (!orgId) {
    return res.status(400).json({ message: 'Organization ID required' });
  }
  
  if (req.user.organizationId !== orgId) {
    return res.status(403).json({
      message: 'You do not have access to this organization'
    });
  }
  
  req.organizationId = orgId;
  next();
};