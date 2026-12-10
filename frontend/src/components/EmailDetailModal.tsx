import { useEffect, useState } from 'react';
import { ExternalLink, X, Clock, Mail, AlertCircle } from 'lucide-react';
import { extractApiErrorMessage, fetchEmailDetail } from '../services/emailApi';
import type { EmailDetail } from '../types/email';
import { formatDateTime } from '../utils/dateUtils';
import { StatusBadge } from './StatusBadge';

interface EmailDetailModalProps {
  emailId: string | null;
  onClose: () => void;
}

export function EmailDetailModal({ emailId, onClose }: EmailDetailModalProps) {
  const [detail, setDetail] = useState<EmailDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!emailId) {
      setDetail(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchEmailDetail(emailId)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err) => {
        if (!cancelled) setError(extractApiErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [emailId]);

  if (!emailId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Email details"
    >
      <div className="animate-fade-slide flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Mail className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Email Job Details
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            aria-label="Close details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6">
          {loading && (
            <div className="space-y-3 py-8 text-center text-sm text-slate-500">
              Loading email details...
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {detail && !loading && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                    Subject
                  </p>
                  <h3 className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {detail.subject}
                  </h3>
                </div>
                <StatusBadge status={detail.status} />
              </div>

              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
                <div>
                  <span className="text-xs text-slate-500">Recipient</span>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {detail.recipientEmail}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">BullMQ Job ID</span>
                  <p className="font-mono text-xs text-slate-700 dark:text-slate-300">
                    {detail.bullmqJobId ?? '—'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Scheduled At</span>
                  <p className="text-slate-800 dark:text-slate-200">
                    {formatDateTime(detail.scheduledAt)}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Sent At</span>
                  <p className="text-slate-800 dark:text-slate-200">
                    {formatDateTime(detail.sentAt)}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Retry Count</span>
                  <p className="text-slate-800 dark:text-slate-200">
                    {detail.retryCount} / {detail.maxRetries}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Email ID</span>
                  <p className="font-mono text-xs break-all text-slate-700 dark:text-slate-300">
                    {detail.id}
                  </p>
                </div>
              </div>

              {detail.etherealPreviewUrl && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <div>
                    <p className="text-sm font-medium text-emerald-900 dark:text-emerald-200">
                      Ethereal Test Preview Available
                    </p>
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      Fake SMTP test message (not delivered to real inbox).
                    </p>
                  </div>
                  <a
                    href={detail.etherealPreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    Open Preview <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}

              {detail.errorMessage && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900/60 dark:bg-rose-950/30">
                  <p className="text-xs font-semibold text-rose-800 uppercase dark:text-rose-300">
                    Last Error Message
                  </p>
                  <p className="mt-1 font-mono text-xs break-words text-rose-700 dark:text-rose-200">
                    {detail.errorMessage}
                  </p>
                </div>
              )}

              <div>
                <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">
                  Message Body
                </p>
                <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 text-sm whitespace-pre-wrap text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                  {detail.body}
                </div>
              </div>

              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium tracking-wide text-slate-500 uppercase">
                  <Clock className="h-3.5 w-3.5" /> Delivery Attempt Timeline
                </p>
                {detail.deliveryLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">No delivery events logged yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {detail.deliveryLogs.map((log) => (
                      <li
                        key={log.id}
                        className="flex flex-col justify-between gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs sm:flex-row sm:items-center dark:border-slate-800"
                      >
                        <div>
                          <span className="font-semibold capitalize text-slate-800 dark:text-slate-200">
                            {log.status}
                          </span>
                          {log.attemptNumber > 0 && (
                            <span className="ml-2 text-slate-500">
                              (Attempt #{log.attemptNumber})
                            </span>
                          )}
                          {log.message && (
                            <p className="text-slate-600 dark:text-slate-400">{log.message}</p>
                          )}
                        </div>
                        <span className="shrink-0 text-slate-400">
                          {formatDateTime(log.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
