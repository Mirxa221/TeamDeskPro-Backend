// src/routes/ceo/departmentRoutes.js
import express from 'express';
import {
  createDepartment,
  getDepartments,
  getDepartment,
  updateDepartment,
  deleteDepartment,
  updateMemberRole,
  removeMember,
  getAllDepartmentsWithMembers, // NEW
  bulkRemoveMembers,             // NEW
  moveMember                     // NEW
} from '../../controllers/ceo/departmentController.js';
import { protect, requireOrg, authorize } from '../../middleware/authMiddleware.js';

const router = express.Router();

// All department routes require auth + org membership
router.use(protect, requireOrg);

// All org members can list/view departments they belong to
router.get('/', getDepartments);
router.get('/:id', getDepartment);

// NEW: CEO only - Get all departments with full member details
router.get('/members/all', authorize('CEO'), getAllDepartmentsWithMembers);

// NEW: CEO only - Bulk delete members
router.post('/members/bulk-delete', authorize('CEO'), bulkRemoveMembers);

// NEW: CEO only - Move member to different department
router.post('/members/:memberId/move', authorize('CEO'), moveMember);

// CEO only — create and delete departments
router.post('/', authorize('CEO'), createDepartment);
router.delete('/:id', authorize('CEO'), deleteDepartment);

// CEO or dept Manager — update department name/description
router.put('/:id', updateDepartment);

// CEO or dept Manager — manage department members
router.put('/:departmentId/members/:userId/role', updateMemberRole);
router.delete('/:departmentId/members/:userId', removeMember);

export default router;