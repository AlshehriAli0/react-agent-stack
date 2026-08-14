// Minimal reference "online sync" backend for the favorites list.
// No auth, single shared record — a stand-in for a real per-account backend.
// Run with: node server/index.js  (see server/README.md)

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;
const DATA_FILE = path.join(__dirname, 'data.json');

function readStore() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function writeStore(record) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(record), 'utf8');
}

function withCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

const server = http.createServer((req, res) => {
  withCors(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === '/favorites' && req.method === 'GET') {
    const record = readStore();
    res.writeHead(record ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(record ? JSON.stringify(record) : JSON.stringify({ error: 'not found' }));
    return;
  }

  if (req.url === '/favorites' && req.method === 'PUT') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        if (!Array.isArray(parsed.order) || typeof parsed.updatedAt !== 'number') {
          throw new Error('invalid payload');
        }
        // Requests can land out of order (retries, slow connections, two devices
        // writing at once). Never let an older write clobber a newer one that's
        // already stored — always echo back whichever record actually has the
        // highest updatedAt, so the client can tell if its write won or not.
        const current = readStore();
        if (current && current.updatedAt > parsed.updatedAt) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(current));
          return;
        }
        writeStore(parsed);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(parsed));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (req.url === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('favorites sync server is running');
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'not found' }));
});

server.listen(PORT, () => {
  console.log(`favorites sync server listening on http://localhost:${PORT}`);
});
