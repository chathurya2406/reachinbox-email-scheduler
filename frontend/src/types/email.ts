export type EmailStatus =
  | 'pending'
  | 'scheduled'
  | 'processing'
  | 'sent'
  | 'failed'
  | 'cancelled';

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
  status: string;
  message: string | null;
  etherealPreviewUrl: string | null;
  createdAt: string;
}

export interface EmailDetail extends EmailRecord {
  deliveryLogs: EmailDeliveryLog[];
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

export interface PaginatedEmailsResult {
  items: EmailRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ScheduleEmailPayload {
  recipient: string;
  subject: string;
  body: string;
  scheduledAt?: string;
  immediate?: boolean;
  idempotencyKey?: string;
}

export interface HealthStatus {
  success: boolean;
  status: 'healthy' | 'degraded';
  timestamp: string;
  services: {
    api: string;
    mysql: string;
    redis: string;
  };
  queue: {
    waiting: number;
    delayed: number;
    active: number;
    completed: number;
    failed: number;
    pendingJobs: number;
  };
}
