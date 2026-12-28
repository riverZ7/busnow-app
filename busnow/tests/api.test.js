// Run from the project folder: node --test
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn, spawnSync } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const root = path.join(__dirname, '..'), URL_ = 'http://localhost:3199';
const stateFile = path.join(os.tmpdir(), `busnow-test-${process.pid}.json`);
const env = { PATH: process.env.PATH, PORT: '3199', OPERATOR_PASSWORD: 'testpassword1', DRIVER_PINS: 'A-1:482913', STATE_FILE: stateFile };
let server, driver, staff;

const post = async (p, body, token = '') => {
  const r = await fetch(URL_ + p, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
async function snapshot() {
  const stop = new AbortController();
  const r = await fetch(URL_ + '/api/stream', { signal: stop.signal });
  const { value } = await r.body.getReader().read();
  stop.abort();
  return JSON.parse(new TextDecoder().decode(value).slice(6));
}
const bus = async id => (await snapshot()).buses.find(b => b.id === id);

before(async () => {
  server = spawn('node', ['server.js'], { cwd: root, env });
  await new Promise(ok => server.stdout.once('data', ok));
});
after(() => { server.kill(); fs.rmSync(stateFile, { force: true }); });

const refuses = extra => assert.notStrictEqual(spawnSync('node', ['server.js'], { cwd: root, env: { ...env, PORT: '3198', ...extra }, timeout: 3000 }).status, 0);
test('TC01 server refuses a short staff password', () => refuses({ OPERATOR_PASSWORD: 'short' }));
test('TC02 server refuses weak driver PINs', () => { refuses({ DRIVER_PINS: 'A-1:000000' }); refuses({ DRIVER_PINS: 'A-1:12' }); });
test('TC03 config lists routes with paths', async () => {
  const c = await (await fetch(URL_ + '/api/config')).json();
  assert.ok(c.routes.length && c.routes.every(r => r.path.length > 1));
});
test('TC04 control and GPS need a login', async () => {
  assert.strictEqual((await post('/api/operator', { notice: 'x' })).status, 401);
  assert.strictEqual((await post('/api/position', { lat: -25, lng: 28 })).status, 401);
});
test('TC05 driver and staff can sign in', async () => {
  driver = (await post('/api/login', { role: 'driver', bus: 'A-1', secret: '482913' })).body.token;
  staff = (await post('/api/login', { role: 'operator', secret: 'testpassword1' })).body.token;
  assert.ok(driver && staff);
});
test('TC06 roles cannot be crossed', async () => {
  assert.strictEqual((await post('/api/operator', { notice: 'x' }, driver)).status, 401);
  assert.strictEqual((await post('/api/position', { lat: -25, lng: 28 }, staff)).status, 401);
});
test('TC07 driver position reaches riders', async () => {
  await post('/api/position', { lat: -25.75, lng: 28.2, speed: 8 }, driver);
  assert.deepStrictEqual((await bus('A-1')).pos, [28.2, -25.75]);
});
test('TC08 invalid positions and bodies are rejected', async () => {
  for (const b of [{ lat: 999, lng: 28 }, { lat: null, lng: 28 }, { lat: '1', lng: '2' }, 'not json'])
    assert.strictEqual((await post('/api/position', b, driver)).status, 400);
});
test('TC09 notice, delay and stop reach riders', async () => {
  await post('/api/operator', { notice: 'y'.repeat(300) }, staff);
  await post('/api/operator', { bus: 'A-1', late: 10 }, staff);
  assert.strictEqual((await snapshot()).notice.length, 200);
  assert.strictEqual((await bus('A-1')).late, 10);
  await post('/api/operator', { bus: 'A-1', off: true }, staff);
  assert.strictEqual((await bus('A-1')).pos, null);
  await post('/api/operator', { bus: 'A-1', off: false }, staff);
});
test('TC10 notices are saved, positions are not', () => {
  const saved = fs.readFileSync(stateFile, 'utf8');
  assert.ok(saved.includes('notice') && !saved.includes('28.2'));
});
test('TC11 end of trip hides the bus and signs out', async () => {
  await post('/api/offduty', {}, driver);
  assert.strictEqual((await bus('A-1')).pos, null);
  assert.strictEqual((await post('/api/position', { lat: -25, lng: 28 }, driver)).status, 401);
});
test('TC12 private files are not served', async () => {
  for (const p of ['/server.js', '/.env', '/data/routes.json', '/%2e%2e/server.js', '/..%2fserver.js'])
    assert.strictEqual((await fetch(URL_ + p)).status, 404, p);
});
test('TC13 repeated wrong passwords are blocked', async () => {
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await post('/api/login', { role: 'operator', secret: 'wrong' })).status);
  assert.deepStrictEqual(codes, [401, 401, 401, 401, 401, 429]);
});
