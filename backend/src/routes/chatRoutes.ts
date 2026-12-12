import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { askQuestionHandler } from '../controllers/chatController.js';

const router = Router();

router.use(requireAuth);

router.post('/', askQuestionHandler);

export default router;
