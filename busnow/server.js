// BusNow server: no npm packages needed. Run: node --env-file=.env server.js
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { OPERATOR_PASSWORD = '', DRIVER_PINS = '', PORT = 3000, SIMULATE = '', TRUST_PROXY = '' } = process.env;
if (OPERATOR_PASSWORD.length < 10) { console.error('Set OPERATOR_PASSWORD (at least 10 characters) in .env'); process.exit(1); }

const { routes } = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/routes.json'), 'utf8'));
const pins = new Map(DRIVER_PINS.split(',').filter(Boolean).map(p => p.trim().split(':')));
if ([...pins.values()].some(p => !p || p.length < 6 || /^(\d)\1+$/.test(p))) { console.error('Each PIN in DRIVER_PINS needs at least 6 characters and must not be one repeated digit'); process.exit(1); }
const busRoute = new Map(routes.flatMap(r => r.buses.map(b => [b, r.id])));
const stateFile = process.env.STATE_FILE || path.join(__dirname, 'data/state.json');
let state = { notice: '', status: {} };           // saved: notices and delays only
try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
const positions = new Map();                      // memory only: latest point per bus, no history
const sessions = new Map(), clients = new Set(), fails = new Map();
const STALE = 60000, SHIFT = 12 * 3600 * 1000;

const snapshot = () => ({
  notice: state.notice,
  buses: [...busRoute].map(([id, route]) => {
    const p = positions.get(id), s = state.status[id] || {};
    const live = p && Date.now() - p.t < STALE && !s.off;
    return { id, route, late: s.late || 0, off: !!s.off, pos: live ? [p.lng, p.lat] : null, speed: live ? p.speed : null };
  })
});
const broadcast = () => { const m = `data: ${JSON.stringify(snapshot())}\n\n`; clients.forEach(c => c.write(m)); };
setInterval(broadcast, 3000);

const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
const read = req => new Promise((ok, no) => {
  let d = '';
  req.on('data', c => { d += c; if (d.length > 2000) { no(); req.destroy(); } });
  req.on('end', () => { try { ok(JSON.parse(d || '{}') || {}); } catch { no(); } });
});
const who = (req, role) => {
  const s = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
  return s && s.role === role && s.until > Date.now() ? s : null;
};
const ip = req => (TRUST_PROXY && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;

async function api(req, res, url) {
  if (url === '/api/config') return send(res, 200, { routes });
  if (url === '/api/stream') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
    res.write(`data: ${JSON.stringify(snapshot())}\n\n`);
    clients.add(res);
    return req.on('close', () => clients.delete(res));
  }
  if (req.method !== 'POST') return send(res, 404, { error: 'Not found' });
  const body = await read(req);

  if (url === '/api/login') {
    const key = ip(req), f = fails.get(key);
    if (f && f.n >= 5 && Date.now() - f.t < 15 * 60000) return send(res, 429, { error: 'Too many attempts. Wait 15 minutes.' });
    const { role, bus, secret } = body;
    const good = role === 'operator' ? same(secret, OPERATOR_PASSWORD)
      : role === 'driver' && pins.has(bus) && busRoute.has(bus) && same(secret, pins.get(bus));
    if (!good) { fails.set(key, { n: (f && Date.now() - f.t < 15 * 60000 ? f.n : 0) + 1, t: Date.now() }); return send(res, 401, { error: 'Wrong details' }); }
    fails.delete(key);
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { role, bus, until: Date.now() + SHIFT });
    return send(res, 200, { token });
  }
  if (url === '/api/position' || url === '/api/offduty') {
    const s = who(req, 'driver');
    if (!s) return send(res, 401, { error: 'Sign in again' });
    if (url === '/api/offduty') { positions.delete(s.bus); sessions.delete(req.headers.authorization.replace('Bearer ', '')); broadcast(); return send(res, 200, {}); }
    const { lat, lng, speed } = body;
    if (!(Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return send(res, 400, { error: 'Bad position' });
    positions.set(s.bus, { lat, lng, speed: Number.isFinite(speed) ? speed : null, t: Date.now() });
    return send(res, 200, {});
  }
  if (url === '/api/operator') {
    if (!who(req, 'operator')) return send(res, 401, { error: 'Staff only. Sign in again.' });
    const { notice, bus, late, off } = body;
    if (typeof notice === 'string') state.notice = notice.slice(0, 200);
    if (busRoute.has(bus)) state.status[bus] = { late: Math.min(Math.max(Number(late) || 0, 0), 120), off: !!off };
    fs.writeFileSync(stateFile, JSON.stringify(state));
    broadcast();
    return send(res, 200, {});
  }
  send(res, 404, { error: 'Not found' });
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (url.startsWith('/api/')) return api(req, res, url).catch(() => { if (!res.headersSent) send(res, 400, { error: 'Bad request' }); });
  const file = path.join(__dirname, 'public', path.basename(url === '/' ? 'index.html' : url));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': (types[path.extname(file)] || 'text/plain') + '; charset=utf-8' });
    res.end(data);
  });
}).listen(PORT, () => console.log(`BusNow on http://localhost:${PORT}`));

// Fit routes to real roads using the free OSRM demo server: one request per route at start-up.
// It is for light, non-commercial testing only. For launch, add a "path" to each route or host OSRM yourself.
const unfitted = routes.filter(r => !r.path);
unfitted.forEach(r => r.path = [...r.stops, r.stops[0]].map(s => s.at));   // straight lines until roads arrive
(async () => {
  for (const r of unfitted) {
    const line = [...r.stops, r.stops[0]].map(s => s.at);
    try {
      const q = await fetch(`https://router.project-osrm.org/route/v1/driving/${line.join(';')}?geometries=geojson&overview=full`,
        { headers: { 'User-Agent': 'BusNow-prototype' }, signal: AbortSignal.timeout(8000) });
      const j = await q.json();
      if (j.routes?.[0]) r.path = j.routes[0].geometry.coordinates;
      else console.warn(`Route ${r.id}: using straight lines (${j.code || q.status})`);
    } catch { console.warn(`Route ${r.id}: using straight lines (routing server unreachable)`); }
    await new Promise(done => setTimeout(done, 1100));
  }
})();

// SIMULATE=1 moves every bus along its route so you can try the app without phones.
if (SIMULATE) {
  let tick = 0;
  setInterval(() => {
    tick++;
    [...busRoute].forEach(([id, rid], n) => {
      const r = routes.find(x => x.id === rid), p = r.path;
      if (!p) return;
      const x = (tick / 20 + n * 1.5) % (p.length - 1), i = Math.floor(x), t = x - i;
      positions.set(id, { lng: p[i][0] + (p[i + 1][0] - p[i][0]) * t, lat: p[i][1] + (p[i + 1][1] - p[i][1]) * t, speed: null, t: Date.now() });
    });
  }, 1000);
}
