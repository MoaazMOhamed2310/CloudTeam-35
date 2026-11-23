// Watering Duties service (owner: Mahmoud)
// One of the three Community Garden services. Each service has its own backend and its own Vercel deployment.
// Duties, the Open-Meteo forecast and the audit log.
require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');

const app = express();
const PORT = Number(process.env.PORT) || 3002;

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

// Read JSON bodies into req.body
app.use(express.json());

// Root route and health check (Lab 5)
app.get('/', (req, res) => {
  res.status(200).json({ service: 'duties-service' });
});

app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'duties-service', environment: process.env.NODE_ENV || 'development' });
});

// Routes: one line per router
app.use('/api/duties', require('./routes/duties'));
app.use('/api/audit-logs', require('./routes/auditLogs'));

// Route not found
app.use((req, res) => {
  res.status(404).json({
    error: { code: 'ROUTE_NOT_FOUND', message: 'Route not found.' }
  });
});

// Error handler (4 parameters, registered last)
app.use((error, req, res, next) => {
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

// On Vercel the app is exported and Vercel starts it. On the laptop we listen on a port.
if (require.main === module) {
  app.listen(PORT, () => {
    const env = process.env.NODE_ENV || 'development';
    console.log(`duties-service listening on http://localhost:${PORT} (${env})`);
  });
}

module.exports = app;
