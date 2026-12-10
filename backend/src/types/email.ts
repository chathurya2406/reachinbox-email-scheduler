export type EmailStatus =
  | 'pending'
  | 'scheduled'
  | 'processing'
  | 'sent'
  | 'failed'
  | 'cancelled';

export type OutboxEventType = 'SCHEDULE_JOB' | 'CANCEL_JOB' | 'RETRY_JOB';
export type OutboxStatus = 'pending' | 'processed' | 'failed';
export type DeliveryLogStatus =
  | 'scheduled'
  | 'processing'
  | 'sent'
  | 'failed'
  | 'cancelled'
  | 'reconciled';

export interface EmailRecord {
  id: string;
  idempotencyKey: string | null;
  recipientEmail: string;
  subject: string;
  body: string;
  scheduledAt: string;
  status: EmailStatus;
  bullmqJobId: string | null;
  sentAt: string | null;
  retryCount: number;
  maxRetries: number;
  errorMessage: string | null;
  etherealPreviewUrl: string | null;
  etherealMessageId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmailDeliveryLog {
  id: number;
  emailId: string;
  attemptNumber: number;
  status: DeliveryLogStatus;
  message: string | null;
  etherealPreviewUrl: string | null;
  createdAt: string;
}

export interface EmailDetail extends EmailRecord {
  deliveryLogs: EmailDeliveryLog[];
}

export interface OutboxRecord {
  id: number;
  emailId: string;
  eventType: OutboxEventType;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface ScheduleEmailInput {
  recipientEmail: string;
  subject: string;
  body: string;
  scheduledAt: Date;
  immediate?: boolean;
  idempotencyKey?: string;
}

export interface EmailListQuery {
  page: number;
  limit: number;
  status?: EmailStatus;
  search?: string;
  sortBy: 'scheduledAt' | 'createdAt';
  sortOrder: 'asc' | 'desc';
}

export interface PaginatedEmailsResult {
  items: EmailRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface EmailStats {
  total: number;
  pending: number;
  scheduled: number;
  processing: number;
  sent: number;
  failed: number;
  cancelled: number;
  pendingJobs: number;
}
