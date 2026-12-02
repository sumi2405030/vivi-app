import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { sendApiError } from '../utils/auth.js';
import type { SseHub } from '../utils/sseHub.js';

export function createStreamRouter(sseHub: SseHub): Router {
  const router = Router();

  router.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user;
    if (!user) {
      sendApiError(res, 401, 'UNAUTHORIZED', '로그인이 필요합니다. 먼저 로그인해 주세요.');
      return;
    }

    const cleanup = sseHub.addClient(user.id, res, user.expMs);
    req.on('close', cleanup);
  });

  return router;
}
