import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmailDetailModal } from '../components/EmailDetailModal';
import { EmailTable, type EmailTableMode } from '../components/EmailTable';
import {
  cancelEmailRequest,
  extractApiErrorMessage,
  fetchEmails,
  retryEmailRequest,
} from '../services/emailApi';
import type { EmailRecord, EmailStatus, PaginatedEmailsResult } from '../types/email';

interface EmailListPageProps {
  mode: EmailTableMode;
  title: string;
  subtitle: string;
}

const ENDPOINT_MAP: Record<
  EmailTableMode,
  '/emails' | '/emails/scheduled' | '/emails/sent' | '/emails/failed'
> = {
  all: '/emails',
  scheduled: '/emails/scheduled',
  sent: '/emails/sent',
  failed: '/emails/failed',
};

export function EmailListPage({ mode, title, subtitle }: EmailListPageProps) {
  const [data, setData] = useState<PaginatedEmailsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<EmailStatus | ''>('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'cancel' | 'retry';
    email: EmailRecord;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Reset pagination when switching route mode
  useEffect(() => {
    setPage(1);
    setSearch('');
    setStatusFilter('');
    setActionBanner(null);
  }, [mode]);

  const loadEmails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchEmails(ENDPOINT_MAP[mode], {
        page,
        limit: 10,
        search: search || undefined,
        status: mode === 'all' && statusFilter ? statusFilter : undefined,
        sortBy: 'scheduledAt',
        sortOrder,
      });
      setData(result);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [mode, page, search, statusFilter, sortOrder]);

  useEffect(() => {
    void loadEmails();
  }, [loadEmails]);

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    setError(null);
    setActionBanner(null);

    try {
      if (confirmAction.type === 'cancel') {
        await cancelEmailRequest(confirmAction.email.id);
        setActionBanner(`Cancelled scheduled email to ${confirmAction.email.recipientEmail}.`);
      } else {
        await retryEmailRequest(confirmAction.email.id);
        setActionBanner(`Queued retry for ${confirmAction.email.recipientEmail}.`);
      }
      setConfirmAction(null);
      await loadEmails();
    } catch (err) {
      setError(extractApiErrorMessage(err));
      setConfirmAction(null);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {title}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
      </div>

      {actionBanner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
          {actionBanner}
        </div>
      )}

      <EmailTable
        mode={mode}
        data={data}
        loading={loading}
        error={error}
        search={search}
        statusFilter={statusFilter}
        sortOrder={sortOrder}
        onSearchChange={(val) => {
          setPage(1);
          setSearch(val);
        }}
        onStatusFilterChange={(val) => {
          setPage(1);
          setStatusFilter(val);
        }}
        onToggleSortOrder={() => {
          setPage(1);
          setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        }}
        onPageChange={(nextPage) => setPage(nextPage)}
        onRefresh={loadEmails}
        onViewDetail={(id) => setSelectedEmailId(id)}
        onCancelEmail={
          mode === 'scheduled' || mode === 'all'
            ? (email) => setConfirmAction({ type: 'cancel', email })
            : undefined
        }
        onRetryEmail={
          mode === 'failed' || mode === 'all'
            ? (email) => setConfirmAction({ type: 'retry', email })
            : undefined
        }
      />

      <EmailDetailModal emailId={selectedEmailId} onClose={() => setSelectedEmailId(null)} />

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'cancel' ? 'Cancel Scheduled Email?' : 'Retry Failed Email?'
        }
        description={
          confirmAction?.type === 'cancel'
            ? `This will cancel the scheduled email to "${confirmAction.email.recipientEmail}" and remove its pending BullMQ job.`
            : `This will re-queue the failed email to "${confirmAction?.email.recipientEmail}" for immediate delivery.`
        }
        confirmLabel={confirmAction?.type === 'cancel' ? 'Yes, Cancel Email' : 'Yes, Retry Now'}
        variant={confirmAction?.type === 'cancel' ? 'danger' : 'primary'}
        loading={actionLoading}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
