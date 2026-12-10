import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  Clock,
  Mail,
  MailPlus,
  RefreshCw,
} from 'lucide-react';
import { EmailDetailModal } from '../components/EmailDetailModal';
import { StatusBadge } from '../components/StatusBadge';
import {
  extractApiErrorMessage,
  fetchEmails,
  fetchHealth,
  fetchStats,
  reconcileQueueRequest,
} from '../services/emailApi';
import type { EmailRecord, EmailStats, HealthStatus } from '../types/email';
import { formatDateTime } from '../utils/dateUtils';

export function OverviewPage() {
  const [stats, setStats] = useState<EmailStats | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [recentEmails, setRecentEmails] = useState<EmailRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [reconcileNotice, setReconcileNotice] = useState<string | null>(null);
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsData, recentData, healthData] = await Promise.all([
        fetchStats(),
        fetchEmails('/emails', { page: 1, limit: 5, sortBy: 'createdAt', sortOrder: 'desc' }),
        fetchHealth().catch(() => null),
      ]);
      setStats(statsData);
      setRecentEmails(recentData.items);
      setHealth(healthData);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleReconcile = async () => {
    setReconciling(true);
    setReconcileNotice(null);
    try {
      const result = await reconcileQueueRequest();
      setReconcileNotice(
        `Reconciled: ${result.outboxProcessed} outbox events, ${result.reenqueuedMissing} missing jobs restored, ${result.recoveredStuck} stale jobs recovered.`
      );
      await loadDashboard();
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setReconciling(false);
    }
  };

  const statCards = [
    {
      label: 'Total Emails',
      value: stats?.total ?? 0,
      icon: Mail,
      accent: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
      to: '/emails',
    },
    {
      label: 'Scheduled Emails',
      value: stats?.scheduled ?? 0,
      icon: CalendarClock,
      accent: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300',
      to: '/scheduled',
    },
    {
      label: 'Sent Emails',
      value: stats?.sent ?? 0,
      icon: CheckCircle2,
      accent: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300',
      to: '/sent',
    },
    {
      label: 'Failed Emails',
      value: stats?.failed ?? 0,
      icon: AlertOctagon,
      accent: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300',
      to: '/failed',
    },
    {
      label: 'Pending Jobs (BullMQ)',
      value: stats?.pendingJobs ?? 0,
      icon: Clock,
      accent: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300',
      to: '/scheduled',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Dashboard Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Real-time email scheduling metrics backed by MySQL 8 and BullMQ.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReconcile}
            disabled={reconciling}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Activity className="h-4 w-4" />
            {reconciling ? 'Reconciling...' : 'Reconcile Queue'}
          </button>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/schedule"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700"
          >
            <MailPlus className="h-4 w-4" />
            Schedule Email
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {reconcileNotice && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-800 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-200">
          {reconcileNotice}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <div className={`rounded-xl p-2 ${card.accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {loading && !stats ? '—' : card.value}
              </div>
            </Link>
          );
        })}
      </div>

      {/* System Health & Recent Emails */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Infrastructure Health
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Live connectivity and BullMQ queue breakdown.
          </p>

          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Backend API</dt>
              <dd className="font-medium text-emerald-600 dark:text-emerald-400">
                {health?.services.api ?? 'unknown'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">MySQL 8</dt>
              <dd
                className={`font-medium ${
                  health?.services.mysql === 'up'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {health?.services.mysql ?? 'unknown'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Redis (BullMQ)</dt>
              <dd
                className={`font-medium ${
                  health?.services.redis === 'up'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {health?.services.redis ?? 'unknown'}
              </dd>
            </div>
            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Delayed / Waiting / Active</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {health
                    ? `${health.queue.delayed} / ${health.queue.waiting} / ${health.queue.active}`
                    : '—'}
                </span>
              </div>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Email Jobs
            </h2>
            <Link
              to="/emails"
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              View all
            </Link>
          </div>

          {recentEmails.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No emails scheduled yet. Create your first scheduled email!
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {recentEmails.map((email) => (
                <button
                  key={email.id}
                  type="button"
                  onClick={() => setSelectedEmailId(email.id)}
                  className="flex w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {email.subject}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      To: {email.recipientEmail} · {formatDateTime(email.scheduledAt)}
                    </p>
                  </div>
                  <StatusBadge status={email.status} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <EmailDetailModal emailId={selectedEmailId} onClose={() => setSelectedEmailId(null)} />
    </div>
  );
}
