import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailListPage } from '../pages/EmailListPage';
import * as emailApi from '../services/emailApi';
import type { EmailRecord } from '../types/email';

vi.mock('../services/emailApi', async () => {
  const actual = await vi.importActual<typeof import('../services/emailApi')>('../services/emailApi');
  return {
    ...actual,
    fetchEmails: vi.fn(),
    cancelEmailRequest: vi.fn(),
    retryEmailRequest: vi.fn(),
  };
});

function sampleEmail(overrides: Partial<EmailRecord> = {}): EmailRecord {
  const now = new Date().toISOString();
  return {
    id: '11111111-1111-4111-8111-111111111111',
    idempotencyKey: null,
    recipientEmail: 'bob@example.com',
    subject: 'Quarterly Report',
    body: 'Report body',
    scheduledAt: now,
    status: 'scheduled',
    bullmqJobId: 'email-11111111',
    sentAt: null,
    retryCount: 0,
    maxRetries: 3,
    errorMessage: null,
    etherealPreviewUrl: null,
    etherealMessageId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('EmailListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays scheduled emails and allows search & status filtering', async () => {
    const user = userEvent.setup();
    vi.mocked(emailApi.fetchEmails).mockResolvedValue({
      items: [sampleEmail()],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    render(
      <MemoryRouter>
        <EmailListPage mode="all" title="All Emails" subtitle="Audit log" />
      </MemoryRouter>
    );

    expect(await screen.findAllByText('bob@example.com')).not.toHaveLength(0);

    await user.selectOptions(screen.getByLabelText(/filter by status/i), 'sent');
    await waitFor(() => {
      expect(emailApi.fetchEmails).toHaveBeenLastCalledWith(
        '/emails',
        expect.objectContaining({ status: 'sent', page: 1 })
      );
    });

    await user.type(screen.getByLabelText(/search emails/i), 'Quarterly');
    await user.click(screen.getByRole('button', { name: /^search$/i }));
    await waitFor(() => {
      expect(emailApi.fetchEmails).toHaveBeenLastCalledWith(
        '/emails',
        expect.objectContaining({ search: 'Quarterly' })
      );
    });
  });

  it('renders Ethereal preview link on sent emails and error state when API fails', async () => {
    vi.mocked(emailApi.fetchEmails).mockResolvedValueOnce({
      items: [
        sampleEmail({
          status: 'sent',
          sentAt: new Date().toISOString(),
          etherealPreviewUrl: 'https://ethereal.email/message/preview-1',
        }),
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    const { rerender } = render(
      <MemoryRouter>
        <EmailListPage mode="sent" title="Sent Emails" subtitle="Sent log" />
      </MemoryRouter>
    );

    const links = await screen.findAllByRole('link', { name: /view ethereal|ethereal preview/i });
    expect(links[0]).toHaveAttribute('href', 'https://ethereal.email/message/preview-1');

    vi.mocked(emailApi.fetchEmails).mockRejectedValueOnce(new Error('Network offline'));
    rerender(
      <MemoryRouter>
        <EmailListPage mode="failed" title="Failed Emails" subtitle="Failed log" />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Network offline/i)).toBeInTheDocument();
  });
});
