// Shared Tools service (owner: Mayan)
// One of the three Community Garden services. Each service has its own backend and its own Vercel deployment.
require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');

const app = express();
const PORT = Number(process.env.PORT) || 3001;

// Log every request
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.originalUrl}`);
  next();
});

// CORS: only our frontend may call the API (Lab 5)
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:8080')
  .split(',')
  .map((origin) => origin.trim());

app.use(cors({
  origin: allowedOrigins
}));

// Read JSON bodies into req.body (2 MB: a 1 MB damage photo is about 1.4 MB as base64)
app.use(express.json({ limit: '2mb' }));

// Root route and health check (Lab 5)
app.get('/', (req, res) => {
  res.status(200).json({ service: 'tools-service' });
});

app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'tools-service', environment: process.env.NODE_ENV || 'development' });
});

// Routes: one line per router
app.use('/api/tools', require('./routes/tools'));
app.use('/api/loans', require('./routes/loans'));
app.use('/api/reservations', require('./routes/reservations'));
app.use('/api/fines', require('./routes/fines'));
app.use('/api/damage-reports', require('./routes/damageReports'));

// Route not found
app.use((req, res) => {
  res.status(404).json({
    error: { code: 'ROUTE_NOT_FOUND', message: 'Route not found.' }
  });
});

// Error handler (4 parameters, registered last)
app.use((error, req, res, next) => {
  if (error.type === 'entity.too.large') {
    return res.status(413).json({
      error: { code: 'TOO_LARGE', message: 'The request is too large.' }
    });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Request body is not valid JSON.' }
    });
  }
  console.error(error);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' }
  });
});

app.listen(PORT, () => {
  const env = process.env.NODE_ENV || 'development';
  console.log(`tools-service listening on http://localhost:${PORT} (${env})`);
});

module.exports = app;
