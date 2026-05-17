// utils/emailQueue.js
import Queue from 'better-queue';
import { sendEmail } from './emailService.js';

const emailQueue = new Queue(async (task, cb) => {
  try {
    const result = await sendEmail(task.to, task.subject, task.html);
    cb(null, result);
  } catch (err) {
    cb(err);
  }
}, {
  concurrent: 1,
  maxRetries: 3,
  retryDelay: 5000
});

const addToQueue = (data) => {
  return new Promise((resolve, reject) => {
    emailQueue.push(data, (err, result) => {
      if (err) reject(err);
      else resolve(result);
    });
  });
};

const templates = {
  welcome: (name) => `
    <div style="font-family: Arial, sans-serif; max-width: 600px;">
      <h2 style="color: #4CAF50;">Welcome ${name}!</h2>
      <p>Thank you for registering with Task Manager.</p>
      <p>You can now create your organization and start managing tasks.</p>
    </div>
  `,

  otp: (name, otp) => `
    <div style="font-family: Arial, sans-serif; max-width: 600px;">
      <h2 style="color: #2196F3;">Hello ${name}</h2>
      <p>Your one-time verification code is:</p>
      <h1 style="font-size: 40px; letter-spacing: 8px; color: #1a1a1a;">${otp}</h1>
      <p>Valid for <strong>10 minutes</strong>. Do not share this code with anyone.</p>
    </div>
  `,

  orgCreated: (name, orgName) => `
    <div style="font-family: Arial, sans-serif; max-width: 600px;">
      <h2 style="color: #4F46E5;">Organization Created!</h2>
      <p>Hello <strong>${name}</strong>,</p>
      <p>Your organization <strong>${orgName}</strong> has been created successfully.</p>
      <p>You can now add staff members and start assigning tasks.</p>
      <a href="${process.env.FRONTEND_URL}/dashboard"
         style="display: inline-block; padding: 12px 28px; background: #4F46E5; color: white; text-decoration: none; border-radius: 6px; font-weight: bold; margin-top: 20px;">
        Go to Dashboard
      </a>
    </div>
  `,

  staffAdded: (name, managerName, orgName) => `
    <div style="font-family: Arial, sans-serif; max-width: 600px;">
      <h2 style="color: #4CAF50;">You've been added as Staff!</h2>
      <p>Hello <strong>${name}</strong>,</p>
      <p><strong>${managerName}</strong> has added you as <strong>Staff</strong> in <strong>${orgName}</strong>.</p>
      <p>You can now log in and view tasks assigned to you.</p>
      <a href="${process.env.FRONTEND_URL}/login"
         style="display: inline-block; padding: 12px 28px; background: #4CAF50; color: white; text-decoration: none; border-radius: 6px; font-weight: bold; margin-top: 20px;">
        Login to Your Account
      </a>
    </div>
  `,

  teamInvitation: (name, inviterName, organizationName, role, token) => `
    <div style="font-family: Arial, sans-serif; max-width: 600px;">
      <h2 style="color: #4F46E5;">You've been invited to join!</h2>
      <p>Hello <strong>${name}</strong>,</p>
      <p>
        <strong>${inviterName}</strong> has invited you to join 
        <strong>${organizationName}</strong> as <strong>${role}</strong>.
      </p>
      <p>Click the button below to accept the invitation:</p>
      <a href="${process.env.FRONTEND_URL}/accept-invitation?token=${token}"
         style="display: inline-block; padding: 12px 28px; background: #4F46E5; color: white; text-decoration: none; border-radius: 6px; font-weight: bold; margin-top: 20px;">
        Accept Invitation
      </a>
      <p style="margin-top: 20px; color: #666; font-size: 13px;">
        Or copy this link:<br/>
        ${process.env.FRONTEND_URL}/accept-invitation?token=${token}
      </p>
      <p style="color: #999; font-size: 12px; margin-top: 20px;">
        This invitation link will expire in 7 days.
      </p>
    </div>
  `,
};

export const queueWelcomeEmail = (name, email) => {
  return addToQueue({
    to: email,
    subject: 'Welcome to Task Manager!',
    html: templates.welcome(name)
  });
};

export const queueOTPEmail = (email, otp, name) => {
  return addToQueue({
    to: email,
    subject: 'Your Verification Code',
    html: templates.otp(name, otp)
  });
};

export const queueOrgCreatedEmail = (email, name, orgName) => {
  return addToQueue({
    to: email,
    subject: `Organization "${orgName}" Created Successfully`,
    html: templates.orgCreated(name, orgName)
  });
};

export const queueStaffAddedEmail = (email, name, managerName, orgName) => {
  return addToQueue({
    to: email,
    subject: `You've been added as Staff in ${orgName}`,
    html: templates.staffAdded(name, managerName, orgName)
  });
};

export const queueTeamInvitationEmail = (email, name, inviterName, organizationName, role, token) => {
  return addToQueue({
    to: email,
    subject: `${inviterName} invited you to join ${organizationName}`,
    html: templates.teamInvitation(name, inviterName, organizationName, role, token)
  });
};

export const getQueueStatus = () => ({
  length: emailQueue.length
});