import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp } from './server/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// frontend/.env first; the repo-root .env fills in anything it does not set.
dotenv.config({ path: [path.resolve(__dirname, '.env'), path.resolve(__dirname, '..', '.env')], quiet: true });

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const host = process.env.HOST?.trim();
  const onListening = () => {
    const displayHost = !host || host === '0.0.0.0' || host === '::' ? 'localhost' : host;
    console.log(`BriefReady server running on http://${displayHost}:${PORT}`);
  };

  // Omit explicit '0.0.0.0' by default so Node binds dual-stack (IPv4 127.0.0.1 + IPv6 ::1)
  const server = host
    ? app.listen(PORT, host, onListening)
    : app.listen(PORT, onListening);

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop the existing process or set PORT to another port.`);
      process.exit(1);
    }
    throw err;
  });
}

startServer();
