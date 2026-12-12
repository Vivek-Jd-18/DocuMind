import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import documentRoutes from './routes/documentRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp(frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000') {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: frontendUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/documents', documentRoutes);
  app.use('/api/chat', chatRoutes);

  app.use(errorHandler);

  return app;
}
