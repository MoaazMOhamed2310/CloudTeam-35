// AWS Lambda entry point for duties-service (owner: Mahmoud)
// Same idea as Lab 7: serverless-http runs the SAME Express app inside Lambda.
// API Gateway (REST API, Lambda proxy) -> this handler -> server.js routes, controllers, services.
//
// On Lambda the secrets do not come from a .env file. They are read once, when the
// function starts, from AWS Secrets Manager (secret name in SECRET_ID), and then the
// Express app is loaded. Locally and on Vercel, server.js still uses .env as before.
const serverless = require('serverless-http');
const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');

let handleRequest = null;   // made on the first request, reused while the function stays warm

async function loadSecrets() {
  // No keys or addresses in the code: on Lambda the IAM role gives permission (Lab 7)
  const client = new SecretsManagerClient({});
  const result = await client.send(new GetSecretValueCommand({ SecretId: process.env.SECRET_ID }));
  const secrets = JSON.parse(result.SecretString);

  for (const [name, value] of Object.entries(secrets)) {
    process.env[name] = value;
  }
  // Log the names only, never the values
  console.log(`Loaded secrets from ${process.env.SECRET_ID}: ${Object.keys(secrets).join(', ')}`);
}

// API Gateway can send the request headers in "headers", in "multiValueHeaders", or in both.
// serverless-http reads only one of them, so we copy them together first.
function joinHeaders(event) {
  const all = {};
  for (const [name, value] of Object.entries(event.headers || {})) {
    if (value !== undefined && value !== null) all[name.toLowerCase()] = [String(value)];
  }
  for (const [name, values] of Object.entries(event.multiValueHeaders || {})) {
    if (Array.isArray(values) && values.length > 0) all[name.toLowerCase()] = values.map(String);
  }
  event.multiValueHeaders = all;
  event.headers = Object.fromEntries(Object.entries(all).map(([name, values]) => [name, values.join(', ')]));
  return event;
}

// Express 5 thinks a serverless-http request has already been read, so express.json()
// skips it and req.body stays empty. We read the JSON body here and give it to Express.
function addJsonBody(req, event) {
  const type = String(event.headers['content-type'] || '');
  if (!event.body || !type.includes('application/json')) return;

  const text = typeof event.body === 'string'
    ? Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8').toString('utf8')
    : JSON.stringify(event.body);
  try {
    req.body = JSON.parse(text);
  } catch (error) {
    req.body = undefined;   // not valid JSON: the controller answers 400
  }
}

exports.handler = async (event, context) => {
  joinHeaders(event);
  if (!handleRequest) {
    await loadSecrets();
    const app = require('./server');   // must come after the secrets: db/neon.js reads DATABASE_URL
    handleRequest = serverless(app, { request: (req, evt) => addJsonBody(req, evt) });
  }
  return handleRequest(event, context);
};
