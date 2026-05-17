// src/controllers/manager/departmentController.js
import prisma from '../../lib/prisma.js';

// ─── Helper: is the calling user a Manager of this dept? ─────────────────────
const isManagerOf = async (userId, departmentId) => {
  const member = await prisma.departmentMember.findUnique({
    where: { userId_departmentId: { userId, departmentId } },
  });
  return member?.role === 'MANAGER';
};

// ─── CREATE DEPARTMENT ────────────────────────────────────────────────────────
// CEO only (enforced in route via authorize middleware)
export const createDepartment = async (req, res) => {
  try {
    const { name, description } = req.body;
    const { organizationId }    = req.user;

    if (!name)
      return res.status(400).json({ message: 'Department name is required' });

    const existing = await prisma.department.findUnique({
      where: { name_organizationId: { name, organizationId } },
    });
    if (existing)
      return res.status(400).json({ message: 'Department already exists in this organization' });

    const department = await prisma.department.create({
      data: { name, description, organizationId },
    });

    res.status(201).json({ success: true, department });
  } catch (error) {
    console.error('createDepartment error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── GET ALL DEPARTMENTS ──────────────────────────────────────────────────────
// CEO → all org depts
// MANAGER/STAFF → only depts they belong to
export const getDepartments = async (req, res) => {
  try {
    const { organizationId, id: userId, role } = req.user;

    const where = role === 'CEO'
      ? { organizationId }
      : { organizationId, members: { some: { userId } } };

    const departments = await prisma.department.findMany({
      where,
      include: {
        members: {
          include: {
            user: { select: { id: true, name: true, email: true, phone: true } },
          },
        },
        _count: { select: { members: true, tasks: true } },
      },
      orderBy: { name: 'asc' },
    });

    res.json({ success: true, departments });
  } catch (error) {
    console.error('getDepartments error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── GET SINGLE DEPARTMENT ────────────────────────────────────────────────────
export const getDepartment = async (req, res) => {
  try {
    const { id }                          = req.params;
    const { organizationId, id: userId, role } = req.user;

    const department = await prisma.department.findFirst({
      where: { id: parseInt(id), organizationId },
      include: {
        members: {
          include: {
            user: { select: { id: true, name: true, email: true, phone: true, location: true } },
          },
        },
        _count: { select: { tasks: true } },
      },
    });

    if (!department)
      return res.status(404).json({ message: 'Department not found' });

    // Non-admin must be a member
    if (role !== 'CEO') {
      const isMember = department.members.some(m => m.userId === userId);
      if (!isMember)
        return res.status(403).json({ message: 'Access denied' });
    }

    res.json({ success: true, department });
  } catch (error) {
    console.error('getDepartment error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── UPDATE DEPARTMENT ────────────────────────────────────────────────────────
// CEO or dept Manager
export const updateDepartment = async (req, res) => {
  try {
    const { id }                               = req.params;
    const { name, description }                = req.body;
    const { organizationId, id: userId, role } = req.user;

    const dept = await prisma.department.findFirst({
      where: { id: parseInt(id), organizationId },
    });
    if (!dept) return res.status(404).json({ message: 'Department not found' });

    if (role !== 'CEO' && !(await isManagerOf(userId, dept.id)))
      return res.status(403).json({ message: 'Access denied' });

    const updated = await prisma.department.update({
      where: { id: dept.id },
      data: {
        ...(name        !== undefined && { name }),
        ...(description !== undefined && { description }),
      },
    });

    res.json({ success: true, department: updated });
  } catch (error) {
    console.error('updateDepartment error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── DELETE DEPARTMENT ────────────────────────────────────────────────────────
// CEO only (enforced in route)
export const deleteDepartment = async (req, res) => {
  try {
    const { id }           = req.params;
    const { organizationId } = req.user;

    const dept = await prisma.department.findFirst({
      where: { id: parseInt(id), organizationId },
    });
    if (!dept) return res.status(404).json({ message: 'Department not found' });

    await prisma.department.delete({ where: { id: dept.id } });

    res.json({ success: true, message: 'Department deleted successfully' });
  } catch (error) {
    console.error('deleteDepartment error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── UPDATE MEMBER ROLE ───────────────────────────────────────────────────────
// CEO or dept Manager
export const updateMemberRole = async (req, res) => {
  try {
    const { departmentId, userId: targetUserId }          = req.params;
    const { role }                                        = req.body;
    const { organizationId, id: requesterId, role: globalRole } = req.user;

    if (!role || !['MANAGER', 'STAFF'].includes(role))
      return res.status(400).json({ message: 'role must be MANAGER or STAFF' });

    const dept = await prisma.department.findFirst({
      where: { id: parseInt(departmentId), organizationId },
    });
    if (!dept) return res.status(404).json({ message: 'Department not found' });

    if (globalRole !== 'CEO' && !(await isManagerOf(requesterId, dept.id)))
      return res.status(403).json({ message: 'Access denied' });

    const updated = await prisma.departmentMember.update({
      where: {
        userId_departmentId: {
          userId:       parseInt(targetUserId),
          departmentId: parseInt(departmentId),
        },
      },
      data: { role },
    });

    res.json({ success: true, member: updated });
  } catch (error) {
    console.error('updateMemberRole error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── REMOVE MEMBER ────────────────────────────────────────────────────────────
// CEO or dept Manager
export const removeMember = async (req, res) => {
  try {
    const { departmentId, userId: targetUserId }               = req.params;
    const { organizationId, id: requesterId, role: globalRole } = req.user;

    const dept = await prisma.department.findFirst({
      where: { id: parseInt(departmentId), organizationId },
    });
    if (!dept) return res.status(404).json({ message: 'Department not found' });

    if (globalRole !== 'CEO' && !(await isManagerOf(requesterId, dept.id)))
      return res.status(403).json({ message: 'Access denied' });

    await prisma.departmentMember.delete({
      where: {
        userId_departmentId: {
          userId:       parseInt(targetUserId),
          departmentId: parseInt(departmentId),
        },
      },
    });

    res.json({ success: true, message: 'Member removed from department' });
  } catch (error) {
    console.error('removeMember error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};