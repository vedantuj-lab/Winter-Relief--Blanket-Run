import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './backend/src/routes/apiRouter.ts';
import { defaultStore } from './backend/src/repositories/store.ts';
import { isDemoEnvironmentEnabled } from './backend/src/services/authService.ts';
import { loadDemoSeedData } from './backend/src/seed/seedData.ts';

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  if (isDemoEnvironmentEnabled()) {
    const hasCurrentDemoAccounts = defaultStore.read((state) =>
      Object.values(state.users).some(
        (u) => u.isDemoData && u.email.toLowerCase() === 'admin@winterrelief.demo'
      )
    );
    if (!hasCurrentDemoAccounts) {
      await loadDemoSeedData(defaultStore);
      console.log('[Winter Relief] Demo environment seeded with Mumbai logistics dataset.');
    }
  }

  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Origin / CSRF check on mutating API calls when browser Origin header is present
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      if (origin && host) {
        try {
          const parsedOrigin = new URL(origin);
          if (parsedOrigin.host !== String(host)) {
            res.status(403).json({
              error: { code: 'ORIGIN_MISMATCH', message: 'Cross-origin mutating requests are blocked.' },
            });
            return;
          }
        } catch {
          res.status(400).json({
            error: { code: 'INVALID_ORIGIN', message: 'Invalid Origin header.' },
          });
          return;
        }
      }
    }
    next();
  });

  app.use('/api', createApiRouter(defaultStore));

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[Winter Relief] Full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Winter Relief server:', err);
  process.exit(1);
});
