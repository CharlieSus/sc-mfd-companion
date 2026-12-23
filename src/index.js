// SC MFD Companion: reads your own Star Citizen telemetry on this PC and shows it as
// multi-function displays in a browser window on a second monitor.
// Everything stays on this PC: the page is served on 127.0.0.1 only and nothing is sent anywhere else.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const { TelemetryClient } = require('./telemetry');
const { Recorder } = require('./model');

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const OPEN = process.argv.includes('--open');
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const DATA = process.env.SC_MFD_DATA || path.join(ROOT, 'data');
const CONFIG_PATH = process.env.SC_MFD_CONFIG || path.join(ROOT, 'config.json');

let cfg = { port: 8277, game: { addr: '127.0.0.1:2942', passphrase: '' } };
try {
  const saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  cfg = { port: Number(saved.port) || cfg.port, game: { ...cfg.game, ...(saved.game || {}) } };
} catch { /* first run */ }
const PORT = Number(arg('--port')) || cfg.port;
const saveConfig = () => fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
// The passphrase never leaves this process: the page only learns whether one is set.
const publicConfig = () => ({ addr: cfg.game.addr, hasPassphrase: !!cfg.game.passphrase, port: PORT });

fs.mkdirSync(DATA, { recursive: true });
const telemetry = new TelemetryClient();
const recorder = new Recorder(path.join(DATA, 'logbook.json'));
let lastSent = 0;

// Only pages served by this app may read telemetry. Without this check, any website open in a
// browser on this PC could connect to the local port and read it.
const allowedHosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const hostOk = (req) => allowedHosts.includes(req.headers.host);
const originOk = (req) => allowedHosts.some((h) => req.headers.origin === `http://${h}`);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  if (!hostOk(req)) return res.writeHead(403).end('forbidden');
  const url = new URL(req.url, 'http://x');
  const json = (code, body) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));

  if (req.method === 'GET') {
    if (url.pathname === '/api/config') return json(200, publicConfig());
    // Everything a display needs for its first draw.
    if (url.pathname === '/api/start') return json(200, { config: publicConfig(), snap: recorder.snap, log: recorder.log, history: recorder.history });
    if (url.pathname === '/api/logbook') return json(200, recorder.book);
  }
  if (req.method === 'POST') {
    if (!originOk(req)) return json(403, { error: 'forbidden' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e4) req.destroy(); });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        if (url.pathname === '/api/config') {
          if (typeof data.addr === 'string' && /^[\w.-]+:\d+$/.test(data.addr)) cfg.game.addr = data.addr;
          if (typeof data.passphrase === 'string' && data.passphrase.trim()) cfg.game.passphrase = data.passphrase.trim();
          saveConfig();
          telemetry.start(cfg.game.addr, cfg.game.passphrase);
          return json(200, publicConfig());
        }
        if (url.pathname === '/api/session/reset') { recorder.save(); recorder.reset(); broadcast({ type: 'reset' }); return json(200, { ok: true }); }
        if (url.pathname === '/api/logbook/clear') { recorder.clearBook(); return json(200, { ok: true }); }
        if (url.pathname === '/api/quit') { json(200, { ok: true }); recorder.save(); console.log('Stopped from the settings page.'); return void setTimeout(() => process.exit(0), 200); }
        json(404, { error: 'not found' });
      } catch (e) { json(400, { error: String(e.message) }); }
    });
    return;
  }

  const name = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
  const file = path.join(WEB, name);
  if (!TYPES[path.extname(file)] || !fs.existsSync(file)) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] + '; charset=utf-8', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  if (!hostOk(req) || !originOk(req)) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => { if (recorder.snap) ws.send(JSON.stringify({ type: 'snap', snap: recorder.snap })); });
});
function broadcast(msg) {
  const text = JSON.stringify(msg);
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(text);
}

// The game sends 20 frames a second. Every frame is recorded; the displays get 10 a second,
// and straight away when something is added to the event log.
let lastFrame = null;
function tick(frame, force) {
  const { snap, log, sample } = recorder.update(frame, telemetry.status);
  const now = Date.now();
  if (log.length) broadcast({ type: 'log', log });
  if (sample) broadcast({ type: 'sample', sample });
  if (force || log.length || now - lastSent >= 95) { lastSent = now; broadcast({ type: 'snap', snap }); }
}
telemetry.on('frame', (f) => { lastFrame = f; tick(f, false); });
telemetry.on('status', (s) => { if (s !== 'connected') lastFrame = null; console.log(`[game] ${s}`); tick(lastFrame, true); });
setInterval(() => tick(lastFrame, false), 1000);   // keeps clocks and the offline state moving without frames
setInterval(() => recorder.save(), 60000);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { recorder.save(); process.exit(0); });

(async () => {
  telemetry.start(cfg.game.addr, process.env.SC_TELEMETRY_PASSPHRASE || cfg.game.passphrase);
  const url = `http://127.0.0.1:${PORT}/`;
  const openBrowser = () => require('child_process').exec(`start "" "${url}"`);
  server.on('error', (err) => {
    if (err.code !== 'EADDRINUSE') throw err;
    console.log(`Port ${PORT} is already in use. If the companion is already running, its page is opening now.`);
    if (OPEN) openBrowser();
    setTimeout(() => process.exit(0), 500);
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`SC MFD Companion is running: ${url}`);
    console.log('To stop it, use "Stop the app" on the SETUP page or close this window.');
    if (OPEN) openBrowser();
  });
})();
