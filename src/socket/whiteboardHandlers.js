// backend/src/socket/whiteboardHandlers.js - FIXED
import prisma from '../lib/prisma.js';

export function setupWhiteboardHandlers(io) {
  // Track online users per whiteboard
  // boardId (number) -> Map<socketId, { userId, name }>
  // Using Map instead of Set so we can reliably delete by socketId key
  const whiteboardUsers = new Map();

  io.on('connection', (socket) => {
    const userId = socket.userId;
    const user = socket.user;

    console.log(`🎨 Whiteboard socket connected: ${user.name} (${userId})`);

    // ── JOIN WHITEBOARD ──────────────────────────────────────────────────
    socket.on('join_whiteboard', async (boardId) => {
      try {
        const numericBoardId = Number(boardId);

        // Verify user is a collaborator
        const collaborator = await prisma.whiteboardCollaborator.findFirst({
          where: {
            whiteboardId: numericBoardId,
            userId
          }
        });

        if (!collaborator) {
          return socket.emit('whiteboard_error', { message: 'Not authorized to access this board' });
        }

        // Join socket room
        socket.join(`whiteboard_${numericBoardId}`);

        // Track user — use Map keyed by socketId for reliable deletion
        if (!whiteboardUsers.has(numericBoardId)) {
          whiteboardUsers.set(numericBoardId, new Map());
        }
        whiteboardUsers.get(numericBoardId).set(socket.id, { userId, name: user.name });

        // Notify others
        socket.to(`whiteboard_${numericBoardId}`).emit('user_joined_whiteboard', {
          userId,
          name: user.name,
          boardId: numericBoardId
        });

        // Send current online users to the joining user
        const onlineUsers = Array.from(whiteboardUsers.get(numericBoardId).values()).map(u => ({
          userId: u.userId,
          name: u.name
        }));

        socket.emit('whiteboard_users', {
          boardId: numericBoardId,
          users: onlineUsers,
          canEdit: collaborator.canEdit
        });

        console.log(`🎨 ${user.name} joined whiteboard ${numericBoardId} (${onlineUsers.length} users)`);
      } catch (err) {
        console.error('join_whiteboard error:', err);
        socket.emit('whiteboard_error', { message: 'Failed to join whiteboard' });
      }
    });

    // ── LEAVE WHITEBOARD ─────────────────────────────────────────────────
    socket.on('leave_whiteboard', (boardId) => {
      const numericBoardId = Number(boardId);
      socket.leave(`whiteboard_${numericBoardId}`);

      const boardUsers = whiteboardUsers.get(numericBoardId);
      if (boardUsers) {
        boardUsers.delete(socket.id); // reliable Map deletion by key
        if (boardUsers.size === 0) {
          whiteboardUsers.delete(numericBoardId); // clean up empty boards
        }
      }

      socket.to(`whiteboard_${numericBoardId}`).emit('user_left_whiteboard', {
        userId,
        name: user.name,
        boardId: numericBoardId
      });

      console.log(`🎨 ${user.name} left whiteboard ${numericBoardId}`);
    });

    socket.on('whiteboard_elements_change', (data) => {
      const { boardId, elements } = data;
      // Broadcast to ALL other users in the room (not sender)
      socket.to(`whiteboard_${boardId}`).emit('whiteboard_elements_update', {
        elements,
        userId,
        name: user.name
      });
    });

    // ── CURSOR POSITION ──────────────────────────────────────────────────
    socket.on('whiteboard_cursor_move', (data) => {
      const { boardId, x, y } = data;

      socket.to(`whiteboard_${boardId}`).emit('whiteboard_cursor_update', {
        userId,
        name: user.name,
        x,
        y
      });
    });

    // ── SAVE WHITEBOARD ──────────────────────────────────────────────────
    socket.on('whiteboard_save', async (data) => {
      try {
        const { boardId, elements, appState, files } = data;
        const numericBoardId = Number(boardId);

        const collaborator = await prisma.whiteboardCollaborator.findFirst({
          where: {
            whiteboardId: numericBoardId,
            userId,
            canEdit: true
          }
        });

        if (!collaborator) {
          return socket.emit('whiteboard_error', { message: 'You do not have edit permission' });
        }

        await prisma.whiteboard.update({
          where: { id: numericBoardId },
          data: {
            elements: elements ?? undefined,
            appState: appState ?? undefined,
            files: files ?? undefined,
            thumbnail: data.thumbnail ?? undefined,
          }
        });

        // Create history entry
        await prisma.whiteboardHistory.create({
          data: {
            whiteboardId: numericBoardId,
            userId,
            action: 'BOARD_UPDATED',
            detail: 'Board content updated'
          }
        });

        socket.emit('whiteboard_saved', { boardId: numericBoardId });
        socket.to(`whiteboard_${numericBoardId}`).emit('whiteboard_updated', {
          boardId: numericBoardId,
          updatedBy: user.name
        });
        socket.to(`whiteboard_${numericBoardId}`).emit('whiteboard_elements_update', {
          elements: elements,
          userId,
          name: user.name
        });
        console.log(`💾 Whiteboard ${numericBoardId} saved by ${user.name}`);
      } catch (err) {
        console.error('whiteboard_save error:', err);
        socket.emit('whiteboard_error', { message: 'Failed to save whiteboard' });
      }
    });

    // ── DISCONNECT ───────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      // Remove this socket from all whiteboard rooms it was tracking
      whiteboardUsers.forEach((usersMap, boardId) => {
        if (usersMap.has(socket.id)) {
          usersMap.delete(socket.id); // reliable Map deletion

          io.to(`whiteboard_${boardId}`).emit('user_left_whiteboard', {
            userId,
            name: user.name,
            boardId
          });

          if (usersMap.size === 0) {
            whiteboardUsers.delete(boardId); // clean up empty boards
          }
        }
      });

      console.log(`🎨 Whiteboard socket disconnected: ${user.name}`);
    });
  });
}