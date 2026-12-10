import { useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Inbox,
  AlertCircle,
} from 'lucide-react';
import type { EmailRecord, EmailStatus, PaginatedEmailsResult } from '../types/email';
import { formatDateTime } from '../utils/dateUtils';
import { StatusBadge } from './StatusBadge';

export type EmailTableMode = 'all' | 'scheduled' | 'sent' | 'failed';

interface EmailTableProps {
  mode: EmailTableMode;
  data: PaginatedEmailsResult | null;
  loading: boolean;
  error: string | null;
  search: string;
  statusFilter?: EmailStatus | '';
  sortOrder: 'asc' | 'desc';
  onSearchChange: (value: string) => void;
  onStatusFilterChange?: (value: EmailStatus | '') => void;
  onToggleSortOrder: () => void;
  onPageChange: (page: number) => void;
  onRefresh: () => void;
  onViewDetail: (id: string) => void;
  onCancelEmail?: (email: EmailRecord) => void;
  onRetryEmail?: (email: EmailRecord) => void;
}

export function EmailTable({
  mode,
  data,
  loading,
  error,
  search,
  statusFilter = '',
  sortOrder,
  onSearchChange,
  onStatusFilterChange,
  onToggleSortOrder,
  onPageChange,
  onRefresh,
  onViewDetail,
  onCancelEmail,
  onRetryEmail,
}: EmailTableProps) {
  const [searchDraft, setSearchDraft] = useState(search);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchChange(searchDraft);
  };

  const items = data?.items ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: 10, total: 0, totalPages: 1 };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
        <form onSubmit={handleSearchSubmit} className="flex flex-1 items-center gap-2">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => {
                setSearchDraft(e.target.value);
                if (e.target.value === '') onSearchChange('');
              }}
              placeholder="Search recipient, subject, or ID..."
              aria-label="Search emails"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'all' && onStatusFilterChange && (
            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value as EmailStatus | '')}
              aria-label="Filter by status"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">All Statuses</option>
              <option value="scheduled">Scheduled</option>
              <option value="pending">Pending Sync</option>
              <option value="processing">Processing</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          )}

          <button
            type="button"
            onClick={onToggleSortOrder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ArrowUpDown className="h-4 w-4" />
            Scheduled: {sortOrder === 'asc' ? 'Oldest' : 'Newest'}
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="m-4 flex items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-medium text-white hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading && items.length === 0 ? (
        <div className="space-y-3 p-6">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        /* Empty State */
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800">
            <Inbox className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            No emails found
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {search
              ? 'Try clearing your search filter or checking another status.'
              : 'Schedule a new email job to see records appear here.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">
                    {mode === 'sent' ? 'Sent Timestamp' : 'Scheduled Time'}
                  </th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">
                    {mode === 'failed'
                      ? 'Failure Reason'
                      : mode === 'sent'
                        ? 'Ethereal Preview'
                        : 'Job ID'}
                  </th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {items.map((email) => (
                  <tr
                    key={email.id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3.5 font-medium text-slate-900 dark:text-slate-100">
                      {email.recipientEmail}
                    </td>
                    <td className="max-w-xs truncate px-4 py-3.5 text-slate-700 dark:text-slate-300">
                      {email.subject}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                      {mode === 'sent'
                        ? formatDateTime(email.sentAt)
                        : formatDateTime(email.scheduledAt)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <StatusBadge status={email.status} />
                    </td>
                    <td className="max-w-xs px-4 py-3.5">
                      {mode === 'failed' ? (
                        <span className="line-clamp-2 text-xs text-rose-600 dark:text-rose-400">
                          {email.errorMessage ?? 'Delivery failed'}
                        </span>
                      ) : mode === 'sent' || email.etherealPreviewUrl ? (
                        email.etherealPreviewUrl ? (
                          <a
                            href={email.etherealPreviewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            View Ethereal <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">No preview URL</span>
                        )
                      ) : (
                        <span className="font-mono text-xs text-slate-500">
                          {email.bullmqJobId ? `${email.bullmqJobId.slice(0, 18)}...` : '—'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onViewDetail(email.id)}
                          title="View details"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <Eye className="h-4 w-4" />
                        </button>

                        {onCancelEmail &&
                          (email.status === 'scheduled' || email.status === 'pending') && (
                            <button
                              type="button"
                              onClick={() => onCancelEmail(email)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Cancel
                            </button>
                          )}

                        {onRetryEmail && email.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => onRetryEmail(email)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-indigo-300"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Retry
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
            {items.map((email) => (
              <div key={email.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {email.recipientEmail}
                    </p>
                    <p className="truncate text-xs text-slate-600 dark:text-slate-400">
                      {email.subject}
                    </p>
                  </div>
                  <StatusBadge status={email.status} />
                </div>

                <div className="text-xs text-slate-500">
                  {mode === 'sent'
                    ? `Sent: ${formatDateTime(email.sentAt)}`
                    : `Scheduled: ${formatDateTime(email.scheduledAt)}`}
                </div>

                {email.errorMessage && email.status === 'failed' && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{email.errorMessage}</p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onViewDetail(email.id)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    Details
                  </button>
                  {email.etherealPreviewUrl && (
                    <a
                      href={email.etherealPreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      Ethereal Preview <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {onCancelEmail &&
                    (email.status === 'scheduled' || email.status === 'pending') && (
                      <button
                        type="button"
                        onClick={() => onCancelEmail(email)}
                        className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
                      >
                        Cancel
                      </button>
                    )}
                  {onRetryEmail && email.status === 'failed' && (
                    <button
                      type="button"
                      onClick={() => onRetryEmail(email)}
                      className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                    >
                      Retry
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => onPageChange(pagination.page - 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => onPageChange(pagination.page + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
