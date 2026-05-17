import prisma from '../lib/prisma.js';

// ── GET ALL WHITEBOARDS ──────────────────────────────────────────────────────
export const getWhiteboards = async (req, res) => {
  try {
    const userId = req.user.id;
    const orgId = req.user.organizationId;

    // Get boards where user is creator OR collaborator
    const whiteboards = await prisma.whiteboard.findMany({
      where: {
        organizationId: orgId,
        OR: [
          { createdById: userId },
          { collaborators: { some: { userId } } }
        ]
      },
      include: {
        createdBy: { select: { id: true, name: true } },
        collaborators: {
          include: { user: { select: { id: true, name: true } } }
        },
        _count: { select: { collaborators: true } }
      },
      orderBy: { updatedAt: 'desc' }
    });

    res.json({ success: true, data: whiteboards });
  } catch (err) {
    console.error('getWhiteboards error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── GET SINGLE WHITEBOARD ────────────────────────────────────────────────────
export const getWhiteboard = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const whiteboard = await prisma.whiteboard.findFirst({
      where: {
        id: Number(id),
        OR: [
          { createdById: userId },
          { collaborators: { some: { userId } } }
        ]
      },
      include: {
        createdBy: { select: { id: true, name: true } },
        collaborators: {
          include: { user: { select: { id: true, name: true } } }
        }
      }
    });

    if (!whiteboard) {
      return res.status(404).json({ success: false, message: 'Whiteboard not found' });
    }

    res.json({ success: true, data: whiteboard });
  } catch (err) {
    console.error('getWhiteboard error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── CREATE WHITEBOARD ────────────────────────────────────────────────────────
export const createWhiteboard = async (req, res) => {
  try {
    const { name, description, isTemplate } = req.body;
    const userId = req.user.id;
    const orgId = req.user.organizationId;

    if (!name) {
      return res.status(400).json({ success: false, message: 'Board name is required' });
    }

    const whiteboard = await prisma.whiteboard.create({
      data: {
        name,
        description: description || null,
        isTemplate: isTemplate || false,
        organizationId: orgId,
        createdById: userId,
        collaborators: {
          create: { userId, canEdit: true }
        }
      },
      include: {
        createdBy: { select: { id: true, name: true } },
        collaborators: {
          include: { user: { select: { id: true, name: true } } }
        }
      }
    });

    // Create history entry
    await prisma.whiteboardHistory.create({
      data: {
        whiteboardId: whiteboard.id,
        userId,
        action: 'CREATED',
        detail: 'Board created'
      }
    });

    res.status(201).json({ success: true, data: whiteboard });
  } catch (err) {
    console.error('createWhiteboard error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── UPDATE WHITEBOARD ────────────────────────────────────────────────────────
export const updateWhiteboard = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, elements, appState, files, isTemplate } = req.body;
    const userId = req.user.id;

    // Allow updating if user is creator OR a collaborator with edit permission
    const whiteboard = await prisma.whiteboard.findFirst({
      where: {
        id: Number(id),
        OR: [
          { createdById: userId },
          { collaborators: { some: { userId } } }
        ]
      }
    });

    if (!whiteboard) {
      return res.status(404).json({ success: false, message: 'Whiteboard not found or access denied' });
    }

    // If not the owner, ensure collaborator has edit permission
    if (whiteboard.createdById !== userId) {
      const collab = await prisma.whiteboardCollaborator.findFirst({
        where: { whiteboardId: Number(id), userId }
      });
      if (!collab || collab.canEdit === false) {
        return res.status(403).json({ success: false, message: 'You do not have edit permission' });
      }
    }

    const updated = await prisma.whiteboard.update({
      where: { id: Number(id) },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
        ...(elements !== undefined && { elements }),
        ...(appState !== undefined && { appState }),
        ...(files !== undefined && { files }),
        ...(isTemplate !== undefined && { isTemplate }),
      }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('updateWhiteboard error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── DELETE WHITEBOARD ────────────────────────────────────────────────────────
export const deleteWhiteboard = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const whiteboard = await prisma.whiteboard.findFirst({
      where: { id: Number(id), createdById: userId }
    });

    if (!whiteboard) {
      return res.status(404).json({ success: false, message: 'Whiteboard not found or access denied' });
    }

    await prisma.whiteboard.delete({ where: { id: Number(id) } });

    res.json({ success: true, message: 'Whiteboard deleted' });
  } catch (err) {
    console.error('deleteWhiteboard error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── ADD COLLABORATOR ─────────────────────────────────────────────────────────
export const addCollaborator = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId: targetUserId, canEdit = true } = req.body;
    const userId = req.user.id;

    // Check if requester is the owner
    const whiteboard = await prisma.whiteboard.findFirst({
      where: { id: Number(id), createdById: userId }
    });

    if (!whiteboard) {
      return res.status(403).json({ success: false, message: 'Only the board owner can add collaborators' });
    }

    // Check if already a collaborator
    const existing = await prisma.whiteboardCollaborator.findUnique({
      where: {
        whiteboardId_userId: {
          whiteboardId: Number(id),
          userId: Number(targetUserId)
        }
      }
    });

    if (existing) {
      return res.status(400).json({ success: false, message: 'User is already a collaborator' });
    }

    const collaborator = await prisma.whiteboardCollaborator.create({
      data: {
        whiteboardId: Number(id),
        userId: Number(targetUserId),
        canEdit
      },
      include: { user: { select: { id: true, name: true } } }
    });

    // Create history entry
    await prisma.whiteboardHistory.create({
      data: {
        whiteboardId: Number(id),
        userId,
        action: 'COLLABORATOR_ADDED',
        detail: `Added ${collaborator.user.name}`
      }
    });

    res.status(201).json({ success: true, data: collaborator });
  } catch (err) {
    console.error('addCollaborator error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── REMOVE COLLABORATOR ──────────────────────────────────────────────────────
export const removeCollaborator = async (req, res) => {
  try {
    const { id, userId: targetUserId } = req.params;
    const userId = req.user.id;

    const whiteboard = await prisma.whiteboard.findFirst({
      where: { id: Number(id), createdById: userId }
    });

    if (!whiteboard) {
      return res.status(403).json({ success: false, message: 'Only the board owner can remove collaborators' });
    }

    await prisma.whiteboardCollaborator.delete({
      where: {
        whiteboardId_userId: {
          whiteboardId: Number(id),
          userId: Number(targetUserId)
        }
      }
    });

    res.json({ success: true, message: 'Collaborator removed' });
  } catch (err) {
    console.error('removeCollaborator error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── GET WHITEBOARD HISTORY ───────────────────────────────────────────────────
export const getWhiteboardHistory = async (req, res) => {
  try {
    const { id } = req.params;

    const history = await prisma.whiteboardHistory.findMany({
      where: { whiteboardId: Number(id) },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50
    });

    res.json({ success: true, data: history });
  } catch (err) {
    console.error('getWhiteboardHistory error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const toggleStarWhiteboard = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
      console.log('⭐ toggleStar called - boardId:', id, 'userId:', userId);
    let collaborator = await prisma.whiteboardCollaborator.findUnique({
      where: {
        whiteboardId_userId: {
          whiteboardId: Number(id),
          userId
        }
      }
    });

    // If no collaborator record, check if user is the board owner
    if (!collaborator) {
      const board = await prisma.whiteboard.findFirst({
        where: { id: Number(id), createdById: userId }
      });

      if (board) {
        // Owner auto-added as collaborator
        collaborator = await prisma.whiteboardCollaborator.create({
          data: {
            whiteboardId: Number(id),
            userId,
            canEdit: true,
            isStarred: false
          }
        });
      } else {
        return res.status(403).json({ 
          success: false, 
          message: 'Not authorized to access this board' 
        });
      }
    }

    // Now toggle the star
    const updated = await prisma.whiteboardCollaborator.update({
      where: {
        whiteboardId_userId: {
          whiteboardId: Number(id),
          userId
        }
      },
      data: { isStarred: !collaborator.isStarred }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('toggleStarWhiteboard error:', err);
    res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
};