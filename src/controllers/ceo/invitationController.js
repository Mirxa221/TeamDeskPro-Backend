// src/controllers/ceo/invitationController.js
import prisma from '../../lib/prisma.js';
import crypto from 'crypto';
import { queueTeamInvitationEmail } from '../../utils/emailQueue.js';


export const sendInvitation = async (req, res) => {
  try {
    const { email, name, role, departmentId } = req.body;
    const { id: invitedBy, organizationId, role: inviterRole } = req.user;

    if (!email || !name || !role) {
      return res.status(400).json({ message: 'email, name and role are required' });
    }

    if (!['MANAGER', 'STAFF'].includes(role)) {
      return res.status(400).json({ message: 'role must be MANAGER or STAFF' });
    }

    if (inviterRole !== 'CEO' && inviterRole !== 'MANAGER') {
      return res.status(403).json({ message: 'Only CEOs or managers can send invitations' });
    }

    if (inviterRole === 'MANAGER' && role !== 'STAFF') {
      return res.status(403).json({ message: 'Managers can only invite Staff members' });
    }

    if (departmentId) {
      const department = await prisma.department.findFirst({
        where: { id: parseInt(departmentId), organizationId }
      });
      if (!department) {
        return res.status(404).json({ message: 'Department not found' });
      }
    }

    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true }
    });

    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: email.toLowerCase() }
    });

    if (existingUser?.organizationId && existingUser.organizationId !== organizationId) {
      return res.status(400).json({ message: 'This user already belongs to another organization' });
    }

    if (existingUser?.organizationId === organizationId) {
      return res.status(400).json({ message: 'User is already in this organization' });
    }

    const pendingInvite = await prisma.teamInvitation.findFirst({
      where: {
        email: email.toLowerCase(),
        organizationId,
        status: 'PENDING'
      },
    });

    if (pendingInvite) {
      return res.status(400).json({ message: 'A pending invitation already exists for this email' });
    }

    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const invitation = await prisma.teamInvitation.create({
      data: {
        email: email.toLowerCase(),
        name,
        organizationId,
        role,
        token,
        invitedBy,
        expiresAt,
        departmentId: departmentId ? parseInt(departmentId) : null,
      },
    });

    await queueTeamInvitationEmail(
      email,
      name,
      req.user.name,
      organization.name,
      role,
      token,
    );

    res.status(201).json({
      success: true,
      message: 'Invitation sent successfully',
      invitation
    });
  } catch (error) {
    console.error('sendInvitation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
export const verifyInvitation = async (req, res) => {
  try {
    const { token } = req.params;

    const invitation = await prisma.teamInvitation.findUnique({
      where: { token },
      include: {
        organization: { select: { id: true, name: true, slug: true } },
        inviter: { select: { name: true, email: true } },
      },
    });

    if (!invitation) {
      return res.status(404).json({ message: 'Invalid invitation token' });
    }

    if (invitation.status === 'ACCEPTED') {
      return res.status(400).json({ message: 'Invitation already accepted' });
    }

    if (invitation.status === 'EXPIRED' || new Date() > invitation.expiresAt) {
      await prisma.teamInvitation.update({
        where: { id: invitation.id },
        data: { status: 'EXPIRED' }
      });
      return res.status(400).json({ message: 'Invitation has expired' });
    }

    res.json({
      success: true,
      invitation: {
        email: invitation.email,
        name: invitation.name,
        organization: invitation.organization,
        role: invitation.role,
        invitedBy: invitation.inviter.name,
      },
    });
  } catch (error) {
    console.error('verifyInvitation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const acceptInvitation = async (req, res) => {
  try {
    const { token } = req.body;
    const { id: userId, email: userEmail } = req.user;

    const invitation = await prisma.teamInvitation.findUnique({
      where: { token },
      include: { organization: true },
    });

    if (!invitation) {
      return res.status(404).json({ message: 'Invalid invitation token' });
    }

    if (invitation.status === 'ACCEPTED') {
      return res.status(400).json({ message: 'Invitation already accepted' });
    }

    if (invitation.status === 'EXPIRED' || new Date() > invitation.expiresAt) {
      await prisma.teamInvitation.update({
        where: { id: invitation.id },
        data: { status: 'EXPIRED' }
      });
      return res.status(400).json({ message: 'Invitation has expired' });
    }

    if (userEmail !== invitation.email) {
      return res.status(403).json({ message: 'This invitation is for a different email address' });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (user.organizationId && user.organizationId !== invitation.organizationId) {
      return res.status(400).json({ message: 'You already belong to a different organization' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          organizationId: invitation.organizationId,
          role: invitation.role
        },
      });

      if (invitation.departmentId) {
        const existingMember = await tx.departmentMember.findUnique({
          where: {
            userId_departmentId: {
              userId,
              departmentId: invitation.departmentId
            }
          }
        });

        if (existingMember) {
          await tx.departmentMember.update({
            where: {
              userId_departmentId: {
                userId,
                departmentId: invitation.departmentId
              }
            },
            data: {
              role: invitation.role === 'MANAGER' ? 'MANAGER' : 'STAFF'
            }
          });
        } else {
          await tx.departmentMember.create({
            data: {
              userId,
              departmentId: invitation.departmentId,
              role: invitation.role === 'MANAGER' ? 'MANAGER' : 'STAFF'
            }
          });
        }
      }

      await tx.teamInvitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED' },
      });
    });

    res.json({
      success: true,
      message: 'Invitation accepted successfully',
      organization: { id: invitation.organization.id, name: invitation.organization.name },
      role: invitation.role,
    });
  } catch (error) {
    console.error('acceptInvitation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getInvitations = async (req, res) => {
  try {
    const { id: userId, organizationId, role } = req.user;

    let where = { organizationId };
    
    if (role === 'MANAGER') {
      where = { invitedBy: userId, organizationId };
    } else if (role === 'CEO') {
      where = { invitedBy: userId, organizationId };
    }

    const invitations = await prisma.teamInvitation.findMany({
      where,
      include: {
        inviter: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, invitations });
  } catch (error) {
    console.error('getInvitations error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
export const cancelInvitation = async (req, res) => {
  try {
    const { id } = req.params;
    const { id: userId, organizationId, role } = req.user;

    const invitation = await prisma.teamInvitation.findFirst({
      where: { id: parseInt(id), organizationId },
    });

    if (!invitation) {
      return res.status(404).json({ message: 'Invitation not found' });
    }

    if (role !== 'CEO' && role !== 'MANAGER' && invitation.invitedBy !== userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    await prisma.teamInvitation.delete({ where: { id: parseInt(id) } });

    res.json({ success: true, message: 'Invitation cancelled' });
  } catch (error) {
    console.error('cancelInvitation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const resendInvitation = async (req, res) => {
  try {
    const { id } = req.params;
    const { id: userId, organizationId, role } = req.user;

    const invitation = await prisma.teamInvitation.findFirst({
      where: { id: parseInt(id), organizationId },
      include: {
        inviter: true,
        organization: { select: { name: true } },
      },
    });

    if (!invitation) {
      return res.status(404).json({ message: 'Invitation not found' });
    }

    if (role !== 'CEO' && role !== 'MANAGER' && invitation.invitedBy !== userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await prisma.teamInvitation.update({
      where: { id: parseInt(id) },
      data: { expiresAt, status: 'PENDING' },
    });

    await queueTeamInvitationEmail(
      invitation.email,
      invitation.name,
      invitation.inviter.name,
      invitation.organization.name,
      invitation.role,
      invitation.token,
    );

    res.json({ success: true, message: 'Invitation resent successfully' });
  } catch (error) {
    console.error('resendInvitation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};