require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { createUploadRouter } = require('./src/routes/upload');
const { notFoundHandler, errorHandler } = require('./src/middleware/errorHandler');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Creates and configures the Express application instance.
 * Exported separately from listen() for clean integration testing.
 *
 * @param {{ uploadsDir?: string, generatedDir?: string }} [options]
 * @returns {import('express').Express}
 */
function createApp(options = {}) {
  const app = express();

  const rootDir = __dirname;
  const uploadsDir = options.uploadsDir || path.join(rootDir, 'uploads');
  const generatedDir = options.generatedDir || path.join(rootDir, 'generated');
  const publicDir = path.join(rootDir, 'public');

  // Security headers configured to support self-contained inline portfolio styles/scripts & Google Fonts
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:'],
          frameSrc: ["'self'"],
          objectSrc: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  // Basic rate limiting for API endpoints
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many requests from this IP. Please wait a few minutes and try again.',
      code: 'RATE_LIMIT_EXCEEDED',
    },
  });

  app.use('/api', apiLimiter);

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      llmConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    });
  });

  // Upload and generation API
  app.use('/api', createUploadRouter({ uploadsDir, generatedDir }));

  // Serve generated static portfolios safely (restricted to UUID directories in generated/)
  app.get('/portfolio/:id', (req, res, next) => {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).type('text/plain').send('Portfolio not found.');
    }
    const portfolioFile = path.join(generatedDir, id, 'index.html');
    if (!fs.existsSync(portfolioFile)) {
      return res.status(404).type('text/plain').send('Portfolio not found.');
    }
    return res.sendFile(portfolioFile);
  });

  // Download generated self-contained HTML file
  app.get('/portfolio/:id/download', (req, res, next) => {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).json({ error: 'Portfolio not found.', code: 'NOT_FOUND' });
    }
    const portfolioFile = path.join(generatedDir, id, 'index.html');
    if (!fs.existsSync(portfolioFile)) {
      return res.status(404).json({ error: 'Portfolio not found.', code: 'NOT_FOUND' });
    }
    return res.download(portfolioFile, 'portfolio.html');
  });

  // Static frontend assets (upload page)
  app.use(express.static(publicDir));

  // 404 and global error handlers
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Resume2Portfolio running at http://localhost:${PORT}`);
  });
}

module.exports = { createApp };
