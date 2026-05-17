



import prisma from '../lib/prisma.js';
import { queueOrgCreatedEmail } from '../utils/emailQueue.js';

export const createOrganization = async (req, res) => {
  try {
    const { name, slug } = req.body;
    const userId = req.user.id;

    if (!name || !slug) {
      return res.status(400).json({ message: 'Name and slug are required' });
    }

    const existingOrg = await prisma.organization.findUnique({
      where: { slug }
    });

    if (existingOrg) {
      return res.status(400).json({ message: 'Organization slug already exists' });
    }

    const organization = await prisma.organization.create({
      data: {
        name,
        slug,
        ownerId: userId
      }
    });

    await prisma.user.update({
      where: { id: userId },
      data: { organizationId: organization.id }
    });

    const user = await prisma.user.findUnique({ where: { id: userId } });
    await queueOrgCreatedEmail(user.email, user.name, organization.name);

    res.status(201).json({
      success: true,
      message: 'Organization created successfully',
      organization
    });
  } catch (error) {
    console.error('createOrganization error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getOrganization = async (req, res) => {
  try {
    const { id } = req.params;
    const organization = await prisma.organization.findUnique({
      where: { id: parseInt(id) },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: { select: { users: true, tasks: true } }
      }
    });

    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    res.json({ success: true, organization });
  } catch (error) {
    console.error('getOrganization error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getOrganizationStaff = async (req, res) => {
  try {
    const { id } = req.params;
    const staff = await prisma.user.findMany({
      where: { organizationId: parseInt(id) },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json({ success: true, staff });
  } catch (error) {
    console.error('getOrganizationStaff error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
export const getDashboardStats = async (req, res) => {
  try {
    const organizationId = parseInt(req.params.orgId);

    // ✅ Counts
    const total = await prisma.user.count({
      where: { organizationId },
    });

    const managers = await prisma.user.count({
      where: { organizationId, role: 'MANAGER' },
    });

    const staff = await prisma.user.count({
      where: { organizationId, role: 'STAFF' },
    });

    const ceo = await prisma.user.count({
      where: { organizationId, role: 'CEO' },
    });

    // ✅ ADD THIS (VERY IMPORTANT)
    const users = await prisma.user.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        location: true,
      },
    });

    // ✅ OPTIONAL (for header name)
    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, slug: true },
    });

    res.json({
      success: true,
      data: {
        organization, // optional but good
        teamStats: {
          total,
          managers,
          staff,
          ceo,
        },
        users, // 🔥 THIS FIXES YOUR ISSUE
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching stats' });
  }
};

export const updateOrganization = async (req, res) => {
  try {
    const { orgId } = req.params;
    const { name, slug } = req.body;
    const userId = req.user.id;

    // Check organization exists and user is owner
    const organization = await prisma.organization.findUnique({
      where: { id: parseInt(orgId) },
    });

    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (organization.ownerId !== userId) {
      return res.status(403).json({ message: 'Only the organization owner can update it' });
    }

    // If slug changed, check uniqueness
    if (slug && slug !== organization.slug) {
      const existingSlug = await prisma.organization.findUnique({
        where: { slug },
      });
      if (existingSlug) {
        return res.status(400).json({ message: 'Slug already taken' });
      }
    }

    // Validate slug format
    if (slug && !/^[a-z0-9-]+$/.test(slug)) {
      return res.status(400).json({ message: 'Slug can only contain lowercase letters, numbers and hyphens' });
    }

    const updated = await prisma.organization.update({
      where: { id: parseInt(orgId) },
      data: {
        ...(name && { name }),
        ...(slug && { slug }),
      },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: { select: { users: true, tasks: true } },
      },
    });

    res.json({
      success: true,
      message: 'Organization updated successfully',
      organization: updated,
    });
  } catch (error) {
    console.error('updateOrganization error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};