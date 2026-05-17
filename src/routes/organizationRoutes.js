import express from 'express';
import { 
  createOrganization, 
  getOrganization, 
  getOrganizationStaff,
  getDashboardStats,
  updateOrganization
} from '../controllers/organizationController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/', protect, createOrganization);
router.get('/:id', protect, getOrganization);
router.get('/:id/staff', protect, getOrganizationStaff);
router.get('/:orgId/dashboard-stats', protect, getDashboardStats);
router.put('/:orgId', protect, updateOrganization);
export default router;