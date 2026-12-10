import { Router } from 'express';
import {
  cancelEmailHandler,
  getEmailByIdHandler,
  getStatsHandler,
  listEmailsByStatusHandler,
  listEmailsHandler,
  reconcileHandler,
  retryEmailHandler,
  scheduleEmailHandler,
} from '../controllers/emailController';
import { scheduleRateLimiter } from '../middleware/rateLimiter';
import { validateBody, validateParams, validateQuery } from '../middleware/validate';
import {
  emailIdParamSchema,
  listEmailsQuerySchema,
  scheduleEmailSchema,
} from '../validation/emailSchemas';

const router = Router();

router.post(
  '/schedule',
  scheduleRateLimiter,
  validateBody(scheduleEmailSchema),
  scheduleEmailHandler
);

router.post('/reconcile', reconcileHandler);

router.get('/stats', getStatsHandler);
router.get('/scheduled', validateQuery(listEmailsQuerySchema), listEmailsByStatusHandler('scheduled'));
router.get('/sent', validateQuery(listEmailsQuerySchema), listEmailsByStatusHandler('sent'));
router.get('/failed', validateQuery(listEmailsQuerySchema), listEmailsByStatusHandler('failed'));
router.get('/', validateQuery(listEmailsQuerySchema), listEmailsHandler);

router.get('/:id', validateParams(emailIdParamSchema), getEmailByIdHandler);
router.delete('/:id', validateParams(emailIdParamSchema), cancelEmailHandler);
router.post('/:id/retry', validateParams(emailIdParamSchema), retryEmailHandler);

export default router;
