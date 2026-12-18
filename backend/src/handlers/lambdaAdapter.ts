import express from 'express';
import { createApiRouter } from '../routes/apiRouter.ts';
import { defaultStore } from '../repositories/store.ts';

/**
 * AWS Lambda-compatible Express app factory.
 * In AWS production deployment behind API Gateway, wrap `createLambdaApp()` with
 * `@vendia/serverless-express` or AWS Lambda Web Adapter.
 */
export function createWinterReliefApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', createApiRouter(defaultStore));
  return app;
}
