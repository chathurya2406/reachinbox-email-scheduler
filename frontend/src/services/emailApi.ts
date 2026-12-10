import axios from 'axios';
import type {
  EmailDetail,
  EmailStats,
  EmailStatus,
  HealthStatus,
  PaginatedEmailsResult,
  ScheduleEmailPayload,
  EmailRecord,
} from '../types/email';

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

export const apiClient = axios.create({
  baseURL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function extractApiErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as
      | { error?: { message?: string; details?: Record<string, string[]> } }
      | undefined;
    if (data?.error?.details) {
      const firstField = Object.values(data.error.details).flat()[0];
      if (firstField) return firstField;
    }
    if (data?.error?.message) {
      return data.error.message;
    }
    if (err.message) return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'An unexpected error occurred';
}

export interface ListEmailsParams {
  page?: number;
  limit?: number;
  status?: EmailStatus;
  search?: string;
  sortBy?: 'scheduledAt' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await apiClient.get<HealthStatus>('/health');
  return res.data;
}

export async function fetchStats(): Promise<EmailStats> {
  const res = await apiClient.get<{ success: boolean; data: EmailStats }>('/emails/stats');
  return res.data.data;
}

export async function fetchEmails(
  endpoint: '/emails' | '/emails/scheduled' | '/emails/sent' | '/emails/failed',
  params: ListEmailsParams
): Promise<PaginatedEmailsResult> {
  const res = await apiClient.get<{ success: boolean; data: PaginatedEmailsResult }>(endpoint, {
    params,
  });
  return res.data.data;
}

export async function fetchEmailDetail(id: string): Promise<EmailDetail> {
  const res = await apiClient.get<{ success: boolean; data: EmailDetail }>(`/emails/${id}`);
  return res.data.data;
}

export async function scheduleEmailRequest(
  payload: ScheduleEmailPayload,
  idempotencyKey?: string
): Promise<{ data: EmailRecord; message: string; duplicate: boolean }> {
  const res = await apiClient.post<{
    success: boolean;
    message: string;
    data: EmailRecord;
    meta?: { duplicate?: boolean };
  }>('/emails/schedule', payload, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });

  return {
    data: res.data.data,
    message: res.data.message,
    duplicate: Boolean(res.data.meta?.duplicate),
  };
}

export async function cancelEmailRequest(id: string): Promise<EmailRecord> {
  const res = await apiClient.delete<{ success: boolean; data: EmailRecord }>(`/emails/${id}`);
  return res.data.data;
}

export async function retryEmailRequest(id: string): Promise<EmailRecord> {
  const res = await apiClient.post<{ success: boolean; data: EmailRecord }>(`/emails/${id}/retry`);
  return res.data.data;
}

export async function reconcileQueueRequest(): Promise<{
  recoveredStuck: number;
  outboxProcessed: number;
  reenqueuedMissing: number;
  errors: number;
}> {
  const res = await apiClient.post<{
    success: boolean;
    data: {
      recoveredStuck: number;
      outboxProcessed: number;
      reenqueuedMissing: number;
      errors: number;
    };
  }>('/emails/reconcile');
  return res.data.data;
}
