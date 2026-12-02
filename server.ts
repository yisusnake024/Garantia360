import express from 'express';
import path from 'node:path';
import { env } from './server/config/env.ts';
import { attachApiAndErrorHandlers, configureBaseMiddleware } from './server/app.ts';

async function startServer() {
  const app = express();
  configureBaseMiddleware(app);
  attachApiAndErrorHandlers(app);

  if (env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`GARANTÍA360 server listening on http://0.0.0.0:${env.PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GARANTÍA360 server:', err);
  process.exit(1);
});
