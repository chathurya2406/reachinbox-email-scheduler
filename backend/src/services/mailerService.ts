import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface SendMailPayload {
  emailId: string;
  to: string;
  subject: string;
  text: string;
}

export interface SendMailResult {
  messageId: string | null;
  previewUrl: string | null;
}

let cachedTransporter: Transporter | null = null;
let transporterPromise: Promise<Transporter> | null = null;

async function createTransporter(): Promise<Transporter> {
  if (env.ETHEREAL_USER && env.ETHEREAL_PASS) {
    logger.info(
      { host: env.ETHEREAL_HOST, port: env.ETHEREAL_PORT, user: env.ETHEREAL_USER },
      'Initializing Ethereal SMTP transporter with configured credentials'
    );
    return nodemailer.createTransport({
      host: env.ETHEREAL_HOST,
      port: env.ETHEREAL_PORT,
      secure: env.ETHEREAL_PORT === 465,
      auth: {
        user: env.ETHEREAL_USER,
        pass: env.ETHEREAL_PASS,
      },
    });
  }

  logger.info('No ETHEREAL_USER/ETHEREAL_PASS configured; creating ephemeral Ethereal test account');
  const testAccount = await nodemailer.createTestAccount();
  logger.info(
    {
      etherealUser: testAccount.user,
      webUrl: testAccount.web,
    },
    'Ethereal test account generated (fake SMTP only; no real emails are delivered)'
  );

  return nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });
}

export async function getMailerTransporter(): Promise<Transporter> {
  if (cachedTransporter) {
    return cachedTransporter;
  }

  if (!transporterPromise) {
    transporterPromise = createTransporter()
      .then((transporter) => {
        cachedTransporter = transporter;
        return transporter;
      })
      .catch((err) => {
        transporterPromise = null;
        throw err;
      });
  }

  return transporterPromise;
}

export function setTransporterForTesting(transporter: Transporter | null): void {
  cachedTransporter = transporter;
  transporterPromise = null;
}

export async function sendTestEmail(payload: SendMailPayload): Promise<SendMailResult> {
  if (env.SIMULATE_SMTP_FAILURE) {
    throw new Error('Simulated SMTP delivery failure (SIMULATE_SMTP_FAILURE=true)');
  }

  const transporter = await getMailerTransporter();
  const info = await transporter.sendMail({
    from: env.EMAIL_FROM,
    to: payload.to,
    subject: payload.subject,
    text: payload.text,
    headers: {
      'X-ReachInbox-Email-Id': payload.emailId,
    },
  });

  const preview = nodemailer.getTestMessageUrl(info);
  return {
    messageId: info.messageId ?? null,
    previewUrl: typeof preview === 'string' ? preview : null,
  };
}
