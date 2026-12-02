import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { checkDatabaseHealth, getPool, type QueryExecutor } from './db/index.js';
import { createAssistantRouter } from './routes/assistant.js';
import { createAuthRouter } from './routes/auth.js';
import {
  createDecisionsRouter,
  createEventsRouter,
  createLogsRouter,
  createMemosRouter,
  createTasksRouter,
} from './routes/data.js';
import { createStreamRouter } from './routes/stream.js';
import { createWeatherRouter } from './routes/weather.js';
import { SseHub } from './utils/sseHub.js';
import { createWeatherService, type WeatherService } from './utils/weather.js';

export interface AppDependencies {
  db?: QueryExecutor;
  checkHealth?: () => Promise<'connected' | 'not_configured' | 'unavailable'>;
  sseHub?: SseHub;
  weatherService?: WeatherService;
  serveClient?: boolean;
  clientDistDir?: string;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const isCompiledServer = currentDir.split(path.sep).includes('dist-server');

export function createApp(deps: AppDependencies = {}): Express {
  const app = express();
  const getDb = () => deps.db ?? getPool();
  const checkHealth = deps.checkHealth ?? checkDatabaseHealth;
  const sseHub = deps.sseHub ?? new SseHub();
  const weatherService = deps.weatherService ?? createWeatherService();

  app.set('trust proxy', 1);
  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    const db = await checkHealth();
    res.status(200).json({
      ok: true,
      service: 'vivi-api',
      db,
    });
  });

  app.use('/api/auth', createAuthRouter(getDb));
  app.use('/api/stream', createStreamRouter(sseHub));
  app.use('/api/weather', createWeatherRouter(weatherService));
  app.use('/api/assistant', createAssistantRouter(getDb, sseHub));
  app.use('/api/tasks', createTasksRouter(getDb, sseHub));
  app.use('/api/memos', createMemosRouter(getDb, sseHub));
  app.use('/api/events', createEventsRouter(getDb, sseHub));
  app.use('/api/decisions', createDecisionsRouter(getDb, sseHub));
  app.use('/api/logs', createLogsRouter(getDb, sseHub));

  const shouldServeClient =
    deps.serveClient ?? (process.env.NODE_ENV === 'production' || isCompiledServer);
  const clientDistDir = deps.clientDistDir ?? path.resolve(process.cwd(), 'dist');
  const clientIndexHtml = path.join(clientDistDir, 'index.html');

  if (shouldServeClient && fs.existsSync(clientIndexHtml)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(clientIndexHtml);
    });
  }

  return app;
}
