// backend/src/socket/socketHandlers.js
import prisma from '../lib/prisma.js';

export function setupSocketHandlers(io) {
  const onlineUsers = new Map();

  io.on('connection', (socket) => {
    const userId = socket.userId;
    const user = socket.user;

    console.log(`✅ Socket connected: ${user.name} (id=${userId}) org=${user.organizationId}`);

    if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Set());
    onlineUsers.get(userId).add(socket.id);

    if (user.organizationId) {
      socket.join(`org_${user.organizationId}`);
      socket.to(`org_${user.organizationId}`).emit('user_online', { userId });
    }

    socket.emit('online_users', { userIds: [...onlineUsers.keys()] });

    socket.on('join_chat', async (chatId) => {
      try {
        const member = await prisma.chatMember.findUnique({
          where: { chatId_userId: { chatId: Number(chatId), userId } },
        });
        if (!member) return socket.emit('error', { message: 'Not a member of this chat' });

        socket.join(`chat_${chatId}`);
        await prisma.chatMember.update({
          where: { chatId_userId: { chatId: Number(chatId), userId } },
          data: { lastReadAt: new Date() },
        });
        socket.emit('joined_chat', { chatId: Number(chatId) });
      } catch (err) {
        console.error('[join_chat] error:', err);
        socket.emit('error', { message: 'Failed to join chat' });
      }
    });

    socket.on('leave_chat', (chatId) => {
      socket.leave(`chat_${chatId}`);
    });

    socket.on('send_message', async (data) => {
      try {
        const { chatId, content, type = 'TEXT', replyToId, fileName, fileUrl, fileSize, fileType } = data;

        if (type === 'TEXT') {
          if (!content || !content.trim()) {
            return socket.emit('error', { message: 'Message cannot be empty' });
          }
          if (content.length > 5000) {
            return socket.emit('error', { message: 'Message too long (max 5000 characters)' });
          }
        }

        const member = await prisma.chatMember.findUnique({
          where: { chatId_userId: { chatId: Number(chatId), userId } },
        });
        if (!member) return socket.emit('error', { message: 'Not a member of this chat' });

        const message = await prisma.chatMessage.create({
          data: {
            chatId: Number(chatId),
            senderId: userId,
            content: content?.trim() || null,
            type,
            replyToId: replyToId ? Number(replyToId) : null,
            fileName: fileName || null,
            fileUrl: fileUrl || null,
            fileSize: fileSize ? Number(fileSize) : null,
            fileType: fileType || null,
          },
          include: {
            sender: { select: { id: true, name: true, role: true } },
            replyTo: { include: { sender: { select: { id: true, name: true } } } },
            reactions: { include: { user: { select: { id: true, name: true } } } },
          },
        });

        await prisma.chat.update({
          where: { id: Number(chatId) },
          data: { updatedAt: new Date() },
        });

        io.to(`chat_${chatId}`).emit('new_message', message);
      } catch (err) {
        console.error('[send_message] error:', err);
        socket.emit('error', { message: 'Failed to send message' });
      }
    });

    socket.on('edit_message', async ({ chatId, messageId, content }) => {
      try {
        if (!content?.trim()) {
          return socket.emit('error', { message: 'Content cannot be empty' });
        }
        if (content.length > 5000) {
          return socket.emit('error', { message: 'Message too long (max 5000 characters)' });
        }

        const message = await prisma.chatMessage.findUnique({
          where: { id: Number(messageId) },
        });
        if (!message) return socket.emit('error', { message: 'Message not found' });
        if (message.senderId !== userId)
          return socket.emit('error', { message: 'You can only edit your own messages' });
        if (message.type !== 'TEXT')
          return socket.emit('error', { message: 'Only text messages can be edited' });

        const updated = await prisma.chatMessage.update({
          where: { id: Number(messageId) },
          data: { content: content.trim() },
          include: {
            sender: { select: { id: true, name: true, role: true } },
            replyTo: { include: { sender: { select: { id: true, name: true } } } },
            reactions: { include: { user: { select: { id: true, name: true } } } },
          },
        });

        io.to(`chat_${chatId}`).emit('message_edited', {
          chatId: Number(chatId),
          messageId: Number(messageId),
          content: updated.content,
          updatedAt: updated.updatedAt,
        });
      } catch (err) {
        console.error('[edit_message] error:', err);
        socket.emit('error', { message: 'Failed to edit message' });
      }
    });

    socket.on('delete_message', async ({ chatId, messageId, mode = 'everyone' }) => {
      try {
        const message = await prisma.chatMessage.findUnique({
          where: { id: Number(messageId) },
        });
        if (!message) return socket.emit('error', { message: 'Message not found' });

        if (mode === 'everyone') {
          const canDelete = message.senderId === userId || ['CEO', 'MANAGER'].includes(user.role);
          if (!canDelete) return socket.emit('error', { message: 'Not authorised' });
          await prisma.chatMessage.delete({ where: { id: Number(messageId) } });
          io.to(`chat_${chatId}`).emit('message_deleted', {
            chatId: Number(chatId),
            messageId: Number(messageId),
            wasPinned: message.isPinned,
            mode: 'everyone'
          });
        } else {
          let deletedFor = [];
          if (Array.isArray(message.deletedFor)) {
            deletedFor = [...message.deletedFor];
          } else if (message.deletedFor && typeof message.deletedFor === 'object') {
            try {
              deletedFor = Array.isArray(message.deletedFor) ? [...message.deletedFor] : [];
            } catch {
              deletedFor = [];
            }
          }
          if (!deletedFor.includes(userId)) deletedFor.push(userId);
          await prisma.chatMessage.update({
            where: { id: Number(messageId) },
            data: { deletedFor },
          });
          socket.emit('message_deleted', {
            chatId: Number(chatId),
            messageId: Number(messageId),
            wasPinned: false,
            mode: 'me'
          });
        }
      } catch (err) {
        console.error('[delete_message] error:', err);
        socket.emit('error', { message: 'Failed to delete message' });
      }
    });

    socket.on('pin_message', async ({ chatId, messageId }) => {
      try {
        const message = await prisma.chatMessage.findUnique({
          where: { id: Number(messageId) },
        });
        if (!message) return socket.emit('error', { message: 'Message not found' });

        const updated = await prisma.chatMessage.update({
          where: { id: Number(messageId) },
          data: { isPinned: !message.isPinned },
        });

        io.to(`chat_${chatId}`).emit('message_pinned', {
          chatId: Number(chatId),
          messageId: Number(messageId),
          isPinned: updated.isPinned,
        });
      } catch (err) {
        console.error('[pin_message] error:', err);
        socket.emit('error', { message: 'Failed to pin message' });
      }
    });

    socket.on('add_reaction', async ({ chatId, messageId, emoji }) => {
      try {
        const existing = await prisma.messageReaction.findUnique({
          where: { messageId_userId_emoji: { messageId: Number(messageId), userId, emoji } },
        });

        if (existing) {
          await prisma.messageReaction.delete({ where: { id: existing.id } });
        } else {
          await prisma.messageReaction.create({
            data: { messageId: Number(messageId), userId, emoji },
          });
        }

        const reactions = await prisma.messageReaction.findMany({
          where: { messageId: Number(messageId) },
          include: { user: { select: { id: true, name: true } } },
        });

        io.to(`chat_${chatId}`).emit('reaction_updated', {
          chatId: Number(chatId),
          messageId: Number(messageId),
          reactions,
        });
      } catch (err) {
        console.error('[add_reaction] error:', err);
        socket.emit('error', { message: 'Failed to update reaction' });
      }
    });

    socket.on('typing_start', ({ chatId }) => {
      socket.to(`chat_${chatId}`).emit('user_typing', {
        userId,
        name: user.name,
        chatId: Number(chatId),
      });
    });

    socket.on('typing_stop', ({ chatId }) => {
      socket.to(`chat_${chatId}`).emit('user_stop_typing', {
        userId,
        chatId: Number(chatId),
      });
    });

    socket.on('mark_read', async ({ chatId }) => {
      try {
        await prisma.chatMember.update({
          where: { chatId_userId: { chatId: Number(chatId), userId } },
          data: { lastReadAt: new Date() },
        });

        socket.to(`chat_${chatId}`).emit('messages_read', {
          chatId: Number(chatId),
          userId,
          readAt: new Date().toISOString(),
        });

        socket.emit('marked_read', { chatId: Number(chatId) });
      } catch (err) {
        console.error('[mark_read] error:', err);
      }
    });

    socket.on('broadcast_announcement', async ({ content, targetChatIds }) => {
      try {
        if (!['CEO', 'MANAGER'].includes(user.role)) {
          return socket.emit('error', { message: 'Not authorised' });
        }
        if (!content?.trim()) {
          return socket.emit('error', { message: 'Announcement content cannot be empty' });
        }

        for (const chatId of targetChatIds) {
          const message = await prisma.chatMessage.create({
            data: {
              chatId: Number(chatId),
              senderId: userId,
              content: content.trim(),
              type: 'ANNOUNCEMENT',
            },
            include: {
              sender: { select: { id: true, name: true, role: true } },
              reactions: { include: { user: { select: { id: true, name: true } } } },
            },
          });
          io.to(`chat_${chatId}`).emit('new_message', message);
        }

        socket.emit('announcement_sent', { count: targetChatIds.length });
      } catch (err) {
        console.error('[broadcast_announcement] error:', err);
        socket.emit('error', { message: 'Failed to broadcast' });
      }
    });

    socket.on('disconnect', () => {
      const sockets = onlineUsers.get(userId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          onlineUsers.delete(userId);
          if (user.organizationId) {
            io.to(`org_${user.organizationId}`).emit('user_offline', { userId });
          }
        }
      }
      console.log(`❌ Socket disconnected: ${user.name} (${userId})`);
    });
  });
}