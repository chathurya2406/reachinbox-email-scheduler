import { NextFunction, Request, Response } from 'express';
import {
  cancelScheduledEmail,
  getDashboardStats,
  getEmailById,
  getEmails,
  retryFailedEmail,
  scheduleEmail,
} from '../services/emailService';
import { reconcilePendingJobs } from '../services/reconciliationService';
import { EmailListQuery, EmailStatus } from '../types/email';

interface ScheduleBody {
  recipient: string;
  subject: string;
  body: string;
  scheduledAt?: string;
  immediate?: boolean;
  idempotencyKey?: string;
}

function getValidatedQuery(res: Response): EmailListQuery {
  return res.locals.validatedQuery as EmailListQuery;
}

export async function scheduleEmailHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as ScheduleBody;
    const headerIdempotencyKey = req.header('Idempotency-Key')?.trim();
    const idempotencyKey = body.idempotencyKey || headerIdempotencyKey || undefined;

    const scheduledAt = body.immediate
      ? new Date()
      : new Date(body.scheduledAt as string);

    const result = await scheduleEmail({
      recipientEmail: body.recipient,
      subject: body.subject,
      body: body.body,
      scheduledAt,
      immediate: body.immediate,
      idempotencyKey,
    });

    const statusCode = result.duplicate ? 200 : result.queued ? 201 : 202;

    res.status(statusCode).json({
      success: true,
      message: result.duplicate
        ? 'Duplicate request detected; returning existing scheduled email'
        : result.queued
          ? 'Email scheduled successfully'
          : 'Email saved to durable outbox; queue sync pending reconciliation',
      data: result.email,
      meta: {
        duplicate: result.duplicate,
        queued: result.queued,
        deliveryNotice:
          'Emails are sent using Ethereal fake SMTP for testing and are not delivered to real inboxes.',
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function listEmailsHandler(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = getValidatedQuery(res);
    const data = await getEmails(query);
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export function listEmailsByStatusHandler(status: EmailStatus) {
  return async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = getValidatedQuery(res);
      const data = await getEmails({
        ...query,
        status,
      });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  };
}

export async function getStatsHandler(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const stats = await getDashboardStats();
    res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (err) {
    next(err);
  }
}

export async function getEmailByIdHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const detail = await getEmailById(String(req.params.id));
    res.status(200).json({
      success: true,
      data: detail,
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelEmailHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cancelled = await cancelScheduledEmail(String(req.params.id));
    res.status(200).json({
      success: true,
      message: 'Scheduled email cancelled successfully',
      data: cancelled,
    });
  } catch (err) {
    next(err);
  }
}

export async function retryEmailHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const retried = await retryFailedEmail(String(req.params.id));
    res.status(200).json({
      success: true,
      message: 'Failed email queued for immediate retry',
      data: retried,
    });
  } catch (err) {
    next(err);
  }
}

export async function reconcileHandler(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const summary = await reconcilePendingJobs();
    res.status(200).json({
      success: true,
      message: 'Reconciliation completed',
      data: summary,
    });
  } catch (err) {
    next(err);
  }
}
