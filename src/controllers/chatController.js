import prisma from '../lib/prisma.js';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import OpenAI from 'openai';


const aiClient = new OpenAI({
  baseURL: process.env.GITHUB_MODELS_BASE_URL || 'https://models.inference.ai.azure.com',
  apiKey: process.env.GITHUB_MODELS_TOKEN,
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = 'uploads/chat';
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, unique + path.extname(file.originalname));
  },
});

export const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|svg|webp|pdf|doc|docx|txt|zip|csv|xlsx/i;
    if (allowed.test(path.extname(file.originalname))) return cb(null, true);
    cb(new Error('File type not allowed'));
  },
});

export const getChats = async (req, res) => {
  try {
    const userId = req.user.id;
    const orgId = req.user.organizationId;

    const chatMembers = await prisma.chatMember.findMany({
      where: { userId, chat: { organizationId: orgId } },
      include: {
        chat: {
          include: {
            members: {
              include: {
                user: { select: { id: true, name: true, role: true, email: true } },
              },
            },
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: { sender: { select: { id: true, name: true } } },
            },
          },
        },
      },
      orderBy: { chat: { updatedAt: 'desc' } },
    });

    const result = await Promise.all(
      chatMembers.map(async (cm) => {
        const unread = await prisma.chatMessage.count({
          where: {
            chatId: cm.chatId,
            createdAt: { gt: cm.lastReadAt ?? new Date(0) },
            senderId: { not: userId },
          },
        });
        return {
          ...cm.chat,
          membership: {
            isPinned: cm.isPinned,
            isMuted: cm.isMuted,
            lastReadAt: cm.lastReadAt,
          },
          unread,
        };
      })
    );

    res.json({ success: true, data: result });
  } catch (err) {
    console.error('getChats error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getMessages = async (req, res) => {
  try {
    const userId = req.user.id;
    const { chatId } = req.params;
    const { cursor, limit = 50 } = req.query;

    const member = await prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
    });
    if (!member) return res.status(403).json({ success: false, message: 'Not a member' });

    const where = { chatId: Number(chatId) };
    if (cursor) where.id = { lt: Number(cursor) };

    const messages = await prisma.chatMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Number(limit),
      include: {
        sender: { select: { id: true, name: true, role: true } },
        replyTo: { include: { sender: { select: { id: true, name: true } } } },
        reactions: { include: { user: { select: { id: true, name: true } } } },
      },
    });

    const filtered = messages.filter((m) => {
      if (!m.deletedFor) return true;
      if (Array.isArray(m.deletedFor)) return !m.deletedFor.includes(userId);
      return true;
    });

    await prisma.chatMember.update({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
      data: { lastReadAt: new Date() },
    });

    res.json({ success: true, data: filtered.reverse() });
  } catch (err) {
    console.error('getMessages error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const createDirectChat = async (req, res) => {
  try {
    const userId = req.user.id;
    const orgId = req.user.organizationId;
    const { targetUserId } = req.body;

    if (!targetUserId) {
      return res.status(400).json({ success: false, message: 'targetUserId is required' });
    }

    const candidates = await prisma.chat.findMany({
      where: {
        type: 'DIRECT',
        organizationId: orgId,
        members: { some: { userId } },
      },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, role: true } } },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { sender: { select: { id: true, name: true } } },
        },
      },
    });

    const existing = candidates.find(
      (c) =>
        c.members.length === 2 &&
        c.members.some((m) => m.userId === Number(targetUserId))
    );

    if (existing) {
      return res.json({
        success: true,
        data: {
          ...existing,
          membership: { isPinned: false, isMuted: false, lastReadAt: null },
          unread: 0,
        },
      });
    }

    const chat = await prisma.chat.create({
      data: {
        type: 'DIRECT',
        organizationId: orgId,
        createdById: userId,
        members: {
          create: [{ userId }, { userId: Number(targetUserId) }],
        },
      },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, role: true } } },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { sender: { select: { id: true, name: true } } },
        },
      },
    });

    res.status(201).json({
      success: true,
      data: {
        ...chat,
        membership: { isPinned: false, isMuted: false, lastReadAt: null },
        unread: 0,
      },
    });
  } catch (err) {
    console.error('createDirectChat error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const createGroupChat = async (req, res) => {
  try {
    const userId = req.user.id;
    const orgId = req.user.organizationId;
    const { name, description, memberIds } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({ success: false, message: 'Group name is required' });
    }

    const allMemberIds = [...new Set([userId, ...(memberIds || []).map(Number)])];

    const chat = await prisma.chat.create({
      data: {
        type: 'GROUP',
        name: name.trim(),
        description: description?.trim() || null,
        organizationId: orgId,
        createdById: userId,
        members: {
          create: allMemberIds.map((id) => ({
            userId: id,
            role: id === userId ? 'ADMIN' : 'MEMBER',
          })),
        },
      },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, role: true } } },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { sender: { select: { id: true, name: true } } },
        },
      },
    });

    res.status(201).json({
      success: true,
      data: {
        ...chat,
        membership: { isPinned: false, isMuted: false, lastReadAt: null },
        unread: 0,
      },
    });
  } catch (err) {
    console.error('createGroupChat error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const togglePinChat = async (req, res) => {
  try {
    const userId = req.user.id;
    const { chatId } = req.params;

    const member = await prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
    });
    if (!member) return res.status(403).json({ success: false, message: 'Not a member' });

    const updated = await prisma.chatMember.update({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
      data: { isPinned: !member.isPinned },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('togglePinChat error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const toggleMuteChat = async (req, res) => {
  try {
    const userId = req.user.id;
    const { chatId } = req.params;

    const member = await prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
    });
    if (!member) return res.status(403).json({ success: false, message: 'Not a member' });

    const updated = await prisma.chatMember.update({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
      data: { isMuted: !member.isMuted },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('toggleMuteChat error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const uploadFile = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' });

    const fileUrl = `${process.env.SERVER_URL || 'http://localhost:5000'}/uploads/chat/${req.file.filename}`;

    res.json({
      success: true,
      data: {
        fileName: req.file.originalname,
        fileUrl,
        fileSize: req.file.size,
        fileType: req.file.mimetype,
        type: req.file.mimetype.startsWith('image/') ? 'IMAGE' : 'FILE',
      },
    });
  } catch (err) {
    console.error('uploadFile error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getPinnedMessages = async (req, res) => {
  try {
    const userId = req.user.id;
    const { chatId } = req.params;

    const member = await prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
    });
    if (!member) return res.status(403).json({ success: false, message: 'Not a member' });

    const messages = await prisma.chatMessage.findMany({
      where: { chatId: Number(chatId), isPinned: true },
      include: { sender: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, data: messages });
  } catch (err) {
    console.error('getPinnedMessages error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getOrgMembers = async (req, res) => {
  try {
    const orgId = req.user.organizationId;
    const userId = req.user.id;

    const members = await prisma.user.findMany({
      where: {
        organizationId: orgId,
        id: { not: userId },
        isVerified: true,
      },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: 'asc' },
    });

    res.json({ success: true, data: members });
  } catch (err) {
    console.error('getOrgMembers error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const deleteChat = async (req, res) => {
  try {
    const userId = req.user.id;
    const { chatId } = req.params;
    const member = await prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
    });
    if (!member) return res.status(404).json({ success: false, message: 'Not a member' });
    await prisma.chatMember.delete({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
    });
    res.json({ success: true, message: 'Chat deleted for you' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const hardDeleteMessage = async (req, res) => {
  try {
    const userId = req.user.id;
    const { chatId, messageId } = req.params;
    const message = await prisma.chatMessage.findUnique({ where: { id: Number(messageId) } });
    if (!message) return res.status(404).json({ success: false, message: 'Message not found' });
    const canDelete = message.senderId === userId || ['CEO', 'MANAGER'].includes(req.user.role);
    if (!canDelete) return res.status(403).json({ success: false, message: 'Not authorised' });
    await prisma.chatMessage.delete({ where: { id: Number(messageId) } });
    res.json({ success: true, message: 'Deleted for everyone' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const softDeleteMessage = async (req, res) => {
  try {
    const userId = req.user.id;
    const { chatId, messageId } = req.params;
    const message = await prisma.chatMessage.findUnique({ where: { id: Number(messageId) } });
    if (!message) return res.status(404).json({ success: false, message: 'Message not found' });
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
    res.json({ success: true, message: 'Deleted for you' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getChatMembers = async (req, res) => {
  try {
    const userId = req.user.id;
    const { chatId } = req.params;
    const member = await prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: Number(chatId), userId } },
    });
    if (!member) return res.status(403).json({ success: false, message: 'Not a member' });
    const members = await prisma.chatMember.findMany({
      where: { chatId: Number(chatId) },
      include: { user: { select: { id: true, name: true, email: true, role: true } } },
      orderBy: { joinedAt: 'asc' },
    });
    res.json({ success: true, data: members });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};



export const generateAISummary = async (req, res) => {
  try {
    const userId = req.user.id;
    const orgId = req.user.organizationId;
    const { chatId } = req.params;
    const { startDate, endDate } = req.query;

    const numericChatId = Number(chatId);

    if (!numericChatId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid chat ID',
      });
    }

    if (!process.env.GITHUB_MODELS_TOKEN) {
      return res.status(500).json({
        success: false,
        message: 'AI token is missing in backend .env',
      });
    }

    // Check chat exists, same organization, and current user is member
    const member = await prisma.chatMember.findFirst({
      where: {
        chatId: numericChatId,
        userId,
        chat: {
          organizationId: orgId,
        },
      },
      include: {
        chat: {
          select: {
            id: true,
            type: true,
            name: true,
            organizationId: true,
          },
        },
      },
    });

    if (!member) {
      return res.status(403).json({
        success: false,
        message: 'You are not allowed to summarize this chat',
      });
    }

    const where = {
      chatId: numericChatId,
      type: {
        in: ['TEXT', 'ANNOUNCEMENT'],
      },
      content: {
        not: null,
      },
    };

    // Default: today's summary
    // Agar frontend startDate/endDate na bheje to aaj ki conversation summarize hogi
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    where.createdAt = {};

    if (startDate) {
      const start = new Date(startDate);
      start.setHours(0, 0, 0, 0);
      where.createdAt.gte = start;
    } else {
      where.createdAt.gte = todayStart;
    }

    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      where.createdAt.lte = end;
    } else {
      where.createdAt.lte = todayEnd;
    }

    // Latest 500 messages fetch karo, phir chronological order mein summarize karo
    const messagesDesc = await prisma.chatMessage.findMany({
      where,
      include: {
        sender: {
          select: {
            name: true,
            role: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 500,
    });

    const messages = messagesDesc.reverse();

    if (!messages.length) {
      return res.status(400).json({
        success: false,
        message: 'No messages found for the selected date',
      });
    }

    const conversation = messages
      .map((m) => {
        const time = new Date(m.createdAt).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
        });

        return `[${time}] ${m.sender.name} (${m.sender.role}): ${m.content}`;
      })
      .join('\n');

    const chatTitle =
      member.chat.type === 'GROUP'
        ? member.chat.name || 'Group Chat'
        : 'Direct Chat';

    const response = await aiClient.chat.completions.create({
      model: process.env.GITHUB_MODELS_MODEL || 'gpt-4o-mini',
      temperature: 0.4,
      max_tokens: 500,
      messages: [
        {
          role: 'system',
          content: `
You are a professional workplace assistant.
Summarize today's chat conversation clearly and concisely.

Return the answer in this format:

Daily Chat Summary:
- Main discussion:
- Key decisions:
- Pending tasks:
- Important people involved:
- Follow-up required:

Keep it simple and useful for CEO, Manager, and Staff users.
Do not add fake information.
If no decisions or pending tasks exist, write "None mentioned".
          `.trim(),
        },
        {
          role: 'user',
          content: `
Chat: ${chatTitle}

Here are the messages:

${conversation}
          `.trim(),
        },
      ],
    });

    const summary = response.choices?.[0]?.message?.content;

    if (!summary) {
      return res.status(500).json({
        success: false,
        message: 'AI did not return a summary',
      });
    }

    const participants = [
      ...new Set(messages.map((m) => m.sender.name)),
    ];

    return res.json({
      success: true,
      summary,
      data: {
        summary,
        totalMessages: messages.length,
        participants,
        generatedAt: new Date().toISOString(),
        dateRange: {
          startDate: startDate || 'today',
          endDate: endDate || 'today',
        },
      },
    });
  } catch (error) {
    console.error('AI Summary error:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to generate summary',
      error: error.message,
    });
  }
};