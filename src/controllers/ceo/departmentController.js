// src/controllers/ceo/departmentController.js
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


// ─── GET ALL DEPARTMENTS WITH FULL MEMBER DETAILS (CEO ONLY) ─────────────────
export const getAllDepartmentsWithMembers = async (req, res) => {
  try {
    const { organizationId } = req.user;

    const departments = await prisma.department.findMany({
      where: { organizationId },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                role: true,
                location: true,
                createdAt: true
              }
            }
          },
          orderBy: [
            { role: 'desc' }, // MANAGER first, then STAFF
            { joinedAt: 'asc' }
          ]
        },
        _count: {
          select: { members: true, tasks: true }
        }
      },
      orderBy: { name: 'asc' }
    });

    // Transform data to separate manager from members
    const transformedDepartments = departments.map(dept => {
      const manager = dept.members.find(m => m.role === 'MANAGER');
      const staffMembers = dept.members.filter(m => m.role === 'STAFF');
      
      return {
        id: dept.id,
        name: dept.name,
        description: dept.description,
        createdAt: dept.createdAt,
        manager: manager ? {
          id: manager.user.id,
          name: manager.user.name,
          email: manager.user.email,
          phone: manager.user.phone,
          role: manager.user.role,
          joinedAt: manager.joinedAt
        } : null,
        members: staffMembers.map(m => ({
          id: m.id,
          userId: m.user.id,
          name: m.user.name,
          email: m.user.email,
          phone: m.user.phone,
          role: m.user.role,
          departmentRole: m.role,
          joinedAt: m.joinedAt
        })),
        totalMembers: dept._count.members,
        totalTasks: dept._count.tasks
      };
    });

    res.json({ success: true, departments: transformedDepartments });
  } catch (error) {
    console.error('getAllDepartmentsWithMembers error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── BULK DELETE MEMBERS ─────────────────────────────────────────────────────
export const bulkRemoveMembers = async (req, res) => {
  try {
    const { memberIds } = req.body;
    const { organizationId, role } = req.user;

    if (!memberIds || !Array.isArray(memberIds) || memberIds.length === 0) {
      return res.status(400).json({ message: 'memberIds array is required' });
    }

    if (role !== 'CEO') {
      return res.status(403).json({ message: 'Only CEO can bulk delete members' });
    }

    // Verify all members belong to the organization
    const members = await prisma.departmentMember.findMany({
      where: {
        id: { in: memberIds.map(id => parseInt(id)) },
        department: { organizationId }
      }
    });

    if (members.length !== memberIds.length) {
      return res.status(403).json({ message: 'Some members not found or access denied' });
    }

    await prisma.departmentMember.deleteMany({
      where: { id: { in: memberIds.map(id => parseInt(id)) } }
    });

    res.json({ 
      success: true, 
      message: `${members.length} members removed successfully` 
    });
  } catch (error) {
    console.error('bulkRemoveMembers error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── MOVE MEMBER TO DIFFERENT DEPARTMENT ─────────────────────────────────────
export const moveMember = async (req, res) => {
  try {
    const { memberId } = req.params;
    const { newDepartmentId, role } = req.body;
    const { organizationId, role: userRole } = req.user;

    if (!newDepartmentId) {
      return res.status(400).json({ message: 'newDepartmentId is required' });
    }

    if (userRole !== 'CEO') {
      return res.status(403).json({ message: 'Only CEO can move members' });
    }

    // Verify current member exists and belongs to org
    const currentMember = await prisma.departmentMember.findFirst({
      where: {
        id: parseInt(memberId),
        department: { organizationId }
      },
      include: { department: true }
    });

    if (!currentMember) {
      return res.status(404).json({ message: 'Member not found' });
    }

    // Verify new department exists in same org
    const newDepartment = await prisma.department.findFirst({
      where: {
        id: parseInt(newDepartmentId),
        organizationId
      }
    });

    if (!newDepartment) {
      return res.status(404).json({ message: 'Target department not found' });
    }

    // Check if user already in target department
    const existingMember = await prisma.departmentMember.findUnique({
      where: {
        userId_departmentId: {
          userId: currentMember.userId,
          departmentId: parseInt(newDepartmentId)
        }
      }
    });

    if (existingMember) {
      return res.status(400).json({ message: 'User already in target department' });
    }

    // Move member
    await prisma.$transaction(async (tx) => {
      await tx.departmentMember.delete({
        where: { id: parseInt(memberId) }
      });

      await tx.departmentMember.create({
        data: {
          userId: currentMember.userId,
          departmentId: parseInt(newDepartmentId),
          role: role || currentMember.role
        }
      });
    });

    res.json({ 
      success: true, 
      message: `Member moved to ${newDepartment.name} successfully` 
    });
  } catch (error) {
    console.error('moveMember error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};