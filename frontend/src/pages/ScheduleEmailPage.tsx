import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eraser, Send } from 'lucide-react';
import { extractApiErrorMessage, scheduleEmailRequest } from '../services/emailApi';
import {
  combineLocalDateAndTimeToIso,
  getDefaultDateAndTime,
} from '../utils/dateUtils';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `key-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ScheduleEmailPage() {
  const defaults = getDefaultDateAndTime(5);
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [date, setDate] = useState(defaults.date);
  const [time, setTime] = useState(defaults.time);
  const [immediate, setImmediate] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleClear = () => {
    const nextDefaults = getDefaultDateAndTime(5);
    setRecipient('');
    setSubject('');
    setBody('');
    setDate(nextDefaults.date);
    setTime(nextDefaults.time);
    setImmediate(false);
    setError(null);
    setSuccessMsg(null);
    setIdempotencyKey(createIdempotencyKey());
  };

  const validateForm = (): string | null => {
    const trimmedRecipient = recipient.trim();
    if (!trimmedRecipient || !EMAIL_REGEX.test(trimmedRecipient)) {
      return 'Please enter a valid recipient email address.';
    }
    if (!subject.trim()) {
      return 'Subject is required.';
    }
    if (!body.trim()) {
      return 'Email body is required.';
    }
    if (!immediate) {
      const iso = combineLocalDateAndTimeToIso(date, time);
      if (!iso) {
        return 'Please select both a valid date and time.';
      }
      if (new Date(iso).getTime() <= Date.now()) {
        return 'Scheduled date and time must be in the future.';
      }
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const scheduledAt = immediate
        ? undefined
        : (combineLocalDateAndTimeToIso(date, time) ?? undefined);

      const response = await scheduleEmailRequest(
        {
          recipient: recipient.trim(),
          subject: subject.trim(),
          body: body.trim(),
          scheduledAt,
          immediate,
          idempotencyKey,
        },
        idempotencyKey
      );

      setSuccessMsg(
        `${response.message} (ID: ${response.data.id}). Note: Delivery uses Ethereal fake SMTP for testing.`
      );
      // Reset form with fresh idempotency key after successful submission
      const nextDefaults = getDefaultDateAndTime(5);
      setRecipient('');
      setSubject('');
      setBody('');
      setDate(nextDefaults.date);
      setTime(nextDefaults.time);
      setImmediate(false);
      setIdempotencyKey(createIdempotencyKey());
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Schedule Email
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Create a persistent BullMQ delayed job backed by MySQL 8 and delivered via Ethereal fake
          SMTP.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <div className="flex gap-4 pl-6 text-xs font-semibold">
            <Link to="/scheduled" className="underline">
              View Scheduled Emails
            </Link>
            <Link to="/sent" className="underline">
              View Sent Emails
            </Link>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <label
            htmlFor="recipient"
            className="block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Recipient Email
          </label>
          <input
            id="recipient"
            type="email"
            required
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder="alice@example.com"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="subject"
            className="block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Subject
          </label>
          <input
            id="subject"
            type="text"
            required
            maxLength={500}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Monthly product update"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="body"
            className="block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Message Body
          </label>
          <textarea
            id="body"
            required
            rows={6}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write your email message..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <input
            id="immediate"
            type="checkbox"
            checked={immediate}
            onChange={(e) => setImmediate(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <label
            htmlFor="immediate"
            className="text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Send immediately (zero delay)
          </label>
        </div>

        {!immediate && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="schedule-date"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Scheduled Date
              </label>
              <input
                id="schedule-date"
                type="date"
                required={!immediate}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="schedule-time"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Scheduled Time
              </label>
              <input
                id="schedule-time"
                type="time"
                required={!immediate}
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={handleClear}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Eraser className="h-4 w-4" />
            Clear Form
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Scheduling...' : 'Schedule Email'}
          </button>
        </div>
      </form>
    </div>
  );
}
