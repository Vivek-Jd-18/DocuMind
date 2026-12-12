import { Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../types/index.js';
import { UnauthorizedError } from '../utils/errors.js';
import * as ragService from '../services/ragService.js';

const chatRequestSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, 'Question cannot be empty')
    .max(2000, 'Question must be 2000 characters or fewer'),
});

export async function askQuestionHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const { question } = chatRequestSchema.parse(req.body);
    const result = await ragService.askQuestion(req.user.id, question);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
