import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScheduleEmailPage } from '../pages/ScheduleEmailPage';
import * as emailApi from '../services/emailApi';

vi.mock('../services/emailApi', async () => {
  const actual = await vi.importActual<typeof import('../services/emailApi')>('../services/emailApi');
  return {
    ...actual,
    scheduleEmailRequest: vi.fn(),
  };
});

describe('ScheduleEmailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates invalid recipient, empty fields, and past scheduling date', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ScheduleEmailPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/recipient email/i), 'invalid-email');
    await user.click(screen.getByRole('button', { name: /schedule email/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid recipient email/i);

    await user.clear(screen.getByLabelText(/recipient email/i));
    await user.type(screen.getByLabelText(/recipient email/i), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: /schedule email/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/subject is required/i);

    await user.type(screen.getByLabelText(/subject/i), 'Hello');
    await user.type(screen.getByLabelText(/message body/i), 'Body content');
    await user.clear(screen.getByLabelText(/scheduled date/i));
    await user.type(screen.getByLabelText(/scheduled date/i), '2020-01-01');
    await user.click(screen.getByRole('button', { name: /schedule email/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/must be in the future/i);
  });

  it('submits valid email form and displays success notification', async () => {
    const user = userEvent.setup();
    vi.mocked(emailApi.scheduleEmailRequest).mockResolvedValue({
      message: 'Email scheduled successfully',
      duplicate: false,
      data: {
        id: 'abc-123',
        idempotencyKey: null,
        recipientEmail: 'alice@example.com',
        subject: 'Hello',
        body: 'Body content',
        scheduledAt: new Date(Date.now() + 600_000).toISOString(),
        status: 'scheduled',
        bullmqJobId: 'email-abc-123',
        sentAt: null,
        retryCount: 0,
        maxRetries: 3,
        errorMessage: null,
        etherealPreviewUrl: null,
        etherealMessageId: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    render(
      <MemoryRouter>
        <ScheduleEmailPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/recipient email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/subject/i), 'Hello');
    await user.type(screen.getByLabelText(/message body/i), 'Body content');
    await user.click(screen.getByRole('button', { name: /schedule email/i }));

    await waitFor(() => {
      expect(emailApi.scheduleEmailRequest).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/Email scheduled successfully/i);
  });

  it('shows server error message if scheduling fails', async () => {
    const user = userEvent.setup();
    vi.mocked(emailApi.scheduleEmailRequest).mockRejectedValue(new Error('Redis queue offline'));

    render(
      <MemoryRouter>
        <ScheduleEmailPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/recipient email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/subject/i), 'Hello');
    await user.type(screen.getByLabelText(/message body/i), 'Body content');
    await user.click(screen.getByLabelText(/send immediately/i));
    await user.click(screen.getByRole('button', { name: /schedule email/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Redis queue offline/i);
  });
});
