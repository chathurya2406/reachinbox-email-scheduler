-- Idempotent MySQL 8 schema for ReachInbox Email Job Scheduler.
-- Safe to re-run: preserves all existing tables and data.

CREATE TABLE IF NOT EXISTS emails (
  id CHAR(36) NOT NULL,
  idempotency_key VARCHAR(128) NULL,
  recipient_email VARCHAR(320) NOT NULL,
  subject VARCHAR(500) NOT NULL,
  body TEXT NOT NULL,
  scheduled_at DATETIME(3) NOT NULL,
  status ENUM('pending', 'scheduled', 'processing', 'sent', 'failed', 'cancelled') NOT NULL DEFAULT 'pending',
  bullmq_job_id VARCHAR(128) NULL,
  sent_at DATETIME(3) NULL,
  retry_count INT UNSIGNED NOT NULL DEFAULT 0,
  max_retries INT UNSIGNED NOT NULL DEFAULT 3,
  error_message TEXT NULL,
  ethereal_preview_url VARCHAR(1000) NULL,
  ethereal_message_id VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_emails_idempotency_key (idempotency_key),
  INDEX idx_emails_status_scheduled (status, scheduled_at),
  INDEX idx_emails_scheduled_at (scheduled_at),
  INDEX idx_emails_bullmq_job_id (bullmq_job_id),
  INDEX idx_emails_recipient (recipient_email),
  INDEX idx_emails_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_outbox (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email_id CHAR(36) NOT NULL,
  event_type ENUM('SCHEDULE_JOB', 'CANCEL_JOB', 'RETRY_JOB') NOT NULL,
  payload JSON NOT NULL,
  status ENUM('pending', 'processed', 'failed') NOT NULL DEFAULT 'pending',
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  last_error TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  processed_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  INDEX idx_outbox_status_created (status, created_at),
  INDEX idx_outbox_email_id (email_id),
  CONSTRAINT fk_outbox_email FOREIGN KEY (email_id) REFERENCES emails (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_delivery_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email_id CHAR(36) NOT NULL,
  attempt_number INT UNSIGNED NOT NULL DEFAULT 1,
  status ENUM('scheduled', 'processing', 'sent', 'failed', 'cancelled', 'reconciled') NOT NULL,
  message TEXT NULL,
  ethereal_preview_url VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  INDEX idx_delivery_logs_email_created (email_id, created_at),
  CONSTRAINT fk_delivery_logs_email FOREIGN KEY (email_id) REFERENCES emails (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
