export const swaggerDocument = {
  openapi: '3.0.3',
  info: {
    title: 'ReachInbox Email Job Scheduler API',
    version: '1.0.0',
    description:
      'Production-grade Email Job Scheduler REST API backed by MySQL 8, Redis, BullMQ delayed jobs, and Nodemailer + Ethereal fake SMTP.',
  },
  servers: [
    {
      url: '/',
      description: 'Current server',
    },
    {
      url: 'http://localhost:4000',
      description: 'Local development server',
    },
  ],
  tags: [
    { name: 'Emails', description: 'Schedule, inspect, cancel, and retry email jobs' },
    { name: 'Health', description: 'Backend, MySQL, Redis, and BullMQ health checks' },
  ],
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Check API, MySQL, Redis, and BullMQ health',
        responses: {
          '200': { description: 'All services healthy' },
          '503': { description: 'One or more dependent services unavailable' },
        },
      },
    },
    '/api/emails/schedule': {
      post: {
        tags: ['Emails'],
        summary: 'Schedule a new email job',
        parameters: [
          {
            in: 'header',
            name: 'Idempotency-Key',
            required: false,
            schema: { type: 'string' },
            description: 'Optional key to safely deduplicate identical schedule requests',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ScheduleEmailRequest' },
            },
          },
        },
        responses: {
          '201': { description: 'Email scheduled and queued in BullMQ' },
          '200': { description: 'Duplicate idempotent request returned existing email' },
          '202': { description: 'Saved in MySQL outbox; pending queue reconciliation' },
          '400': { description: 'Validation error (invalid email, past date, missing fields)' },
        },
      },
    },
    '/api/emails/stats': {
      get: {
        tags: ['Emails'],
        summary: 'Retrieve aggregated email and BullMQ job statistics',
        responses: {
          '200': { description: 'Dashboard statistics' },
        },
      },
    },
    '/api/emails': {
      get: {
        tags: ['Emails'],
        summary: 'Retrieve paginated emails with optional status, search, and sorting',
        parameters: [
          { in: 'query', name: 'page', schema: { type: 'integer', default: 1 } },
          { in: 'query', name: 'limit', schema: { type: 'integer', default: 10 } },
          {
            in: 'query',
            name: 'status',
            schema: {
              type: 'string',
              enum: ['pending', 'scheduled', 'processing', 'sent', 'failed', 'cancelled'],
            },
          },
          { in: 'query', name: 'search', schema: { type: 'string' } },
          {
            in: 'query',
            name: 'sortBy',
            schema: { type: 'string', enum: ['scheduledAt', 'createdAt'], default: 'scheduledAt' },
          },
          {
            in: 'query',
            name: 'sortOrder',
            schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
          },
        ],
        responses: {
          '200': { description: 'Paginated email list' },
        },
      },
    },
    '/api/emails/scheduled': {
      get: {
        tags: ['Emails'],
        summary: 'Retrieve scheduled emails',
        parameters: [
          { in: 'query', name: 'page', schema: { type: 'integer', default: 1 } },
          { in: 'query', name: 'limit', schema: { type: 'integer', default: 10 } },
          { in: 'query', name: 'search', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Scheduled emails list' } },
      },
    },
    '/api/emails/sent': {
      get: {
        tags: ['Emails'],
        summary: 'Retrieve sent emails (processed via Ethereal fake SMTP)',
        parameters: [
          { in: 'query', name: 'page', schema: { type: 'integer', default: 1 } },
          { in: 'query', name: 'limit', schema: { type: 'integer', default: 10 } },
          { in: 'query', name: 'search', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Sent emails list' } },
      },
    },
    '/api/emails/failed': {
      get: {
        tags: ['Emails'],
        summary: 'Retrieve failed emails',
        parameters: [
          { in: 'query', name: 'page', schema: { type: 'integer', default: 1 } },
          { in: 'query', name: 'limit', schema: { type: 'integer', default: 10 } },
          { in: 'query', name: 'search', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Failed emails list' } },
      },
    },
    '/api/emails/{id}': {
      get: {
        tags: ['Emails'],
        summary: 'Retrieve email details and delivery attempt logs',
        parameters: [
          { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'Email details' },
          '404': { description: 'Email not found' },
        },
      },
      delete: {
        tags: ['Emails'],
        summary: 'Cancel a pending or scheduled email and remove its BullMQ job',
        parameters: [
          { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'Email cancelled' },
          '404': { description: 'Email not found' },
          '409': { description: 'Email cannot be cancelled in current state' },
        },
      },
    },
    '/api/emails/{id}/retry': {
      post: {
        tags: ['Emails'],
        summary: 'Retry a failed email immediately',
        parameters: [
          { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'Failed email re-queued' },
          '404': { description: 'Email not found' },
          '409': { description: 'Only failed emails can be retried' },
        },
      },
    },
    '/api/emails/reconcile': {
      post: {
        tags: ['Emails'],
        summary: 'Trigger manual MySQL outbox and BullMQ queue reconciliation',
        responses: { '200': { description: 'Reconciliation summary' } },
      },
    },
  },
  components: {
    schemas: {
      ScheduleEmailRequest: {
        type: 'object',
        required: ['recipient', 'subject', 'body'],
        properties: {
          recipient: { type: 'string', format: 'email', example: 'alice@example.com' },
          subject: { type: 'string', example: 'Welcome to ReachInbox' },
          body: { type: 'string', example: 'Hello! Your scheduled message has arrived.' },
          scheduledAt: {
            type: 'string',
            format: 'date-time',
            example: '2026-12-10T18:30:00.000Z',
          },
          immediate: { type: 'boolean', default: false },
          idempotencyKey: { type: 'string', example: 'req-12345' },
        },
      },
    },
  },
};
