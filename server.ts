import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { apiRouter } from './server/routes';

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const HOST = process.env.HOST || '0.0.0.0';

  // Hostinger / Nginx / LiteSpeed reverse proxy support
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Lightweight security headers (omit X-Frame-Options to preserve iframe embedding)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // JSON payload parser
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // API Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString(), app: 'Gestão Financeira Supermercado' });
  });

  // Mount API routes
  app.use('/api', apiRouter);

  // Catch-all 404 for unhandled API requests to always return JSON (never leak HTML)
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      error: `Endpoint não encontrado: ${req.method} ${req.path}`,
      code: 'API_NOT_FOUND'
    });
  });

  // Vite middleware in development, static files in production
  const isDev = process.env.NODE_ENV !== 'production' && fs.existsSync(path.join(process.cwd(), 'vite.config.ts'));
  if (isDev) {
    try {
      const viteModule = await import('vite');
      const vite = await viteModule.createServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (err) {
      console.warn('Vite dev middleware indisponível, servindo arquivos estáticos:', err);
    }
  } else {
    const candidates = [
      path.join(process.cwd(), 'dist'),
      path.join(__dirname, 'dist'),
      path.join(path.dirname(process.execPath), 'dist'),
      path.join(__dirname, '../dist')
    ];
    const distPath = candidates.find(p => fs.existsSync(path.join(p, 'index.html'))) || candidates[0];

    if (!fs.existsSync(path.join(distPath, 'index.html'))) {
      console.warn(`[Supermercado Financeiro] Aviso: dist/index.html não encontrado em ${distPath}. Execute "npm run build" antes de iniciar.`);
    }

    // Prevent exposing compiled backend bundle or source maps over HTTP
    app.use((req, res, next) => {
      if (/^\/(server\.cjs(\.map)?|.*\.map)$/i.test(req.path)) {
        return res.status(404).end();
      }
      next();
    });

    app.use(express.static(distPath, {
      dotfiles: 'ignore',
      index: 'index.html'
    }));

    app.get('*', (req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (!fs.existsSync(indexFile)) {
        return res.status(503).send('Aplicação ainda não compilada. Execute "npm run build".');
      }
      res.sendFile(indexFile);
    });
  }

  const server = app.listen(PORT, HOST, () => {
    let localIp = 'localhost';
    try {
      const nets = os.networkInterfaces();
      for (const name of Object.keys(nets)) {
        for (const net of nets[name]!) {
          if (net.family === 'IPv4' && !net.internal) {
            localIp = net.address;
            break;
          }
        }
        if (localIp !== 'localhost') break;
      }
    } catch {}

    console.log(`\n============================================================`);
    console.log(`[Supermercado Financeiro] Servidor ativo e rodando!`);
    console.log(`> Neste computador:  http://localhost:${PORT}`);
    console.log(`> Na rede local:     http://${localIp}:${PORT}`);
    console.log(`> Ambiente:          ${process.env.NODE_ENV || 'development'}`);
    console.log(`============================================================\n`);
  });

  const shutdown = (signal: string) => {
    console.log(`[Supermercado Financeiro] Sinal ${signal} recebido. Encerrando servidor com segurança...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
