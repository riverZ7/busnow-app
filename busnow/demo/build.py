# Builds demo/demo.html: the real rider screens with a stand-in server and map, all in the browser.
import json, pathlib, re, random, math
root = pathlib.Path(__file__).resolve().parent.parent
read = lambda p: (root / p).read_text()
routes = json.loads(read('data/routes.json'))['routes']
for r in routes: r['path'] = [s['at'] for s in r['stops']] + [r['stops'][0]['at']]

def line(c): return {"type": "Feature", "properties": {}, "geometry": {"type": "LineString", "coordinates": c}}
def near(p, a, b):
    dx, dy = b[0]-a[0], b[1]-a[1]
    t = max(0, min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / (dx*dx + dy*dy or 1)))
    return math.hypot(p[0]-a[0]-dx*t, p[1]-a[1]-dy*t)
rnd, blocks = random.Random(7), []
for i in range(34):
    for j in range(16):
        x, y = 28.180 + i*.0022, -25.768 + j*.0018
        if any(near((x+.0007, y+.0006), a, b) < .0014 for r in routes for a, b in zip(r['path'], r['path'][1:])): continue
        blocks.append({"type": "Feature", "properties": {"h": rnd.randint(30, 170)}, "geometry": {"type": "Polygon", "coordinates": [[[x,y],[x+.0014,y],[x+.0014,y+.0012],[x,y+.0012],[x,y]]]}})
streets = [line([[28.175+i*.0044, -25.772], [28.175+i*.0044, -25.736]]) for i in range(19)] + [line([[28.172, -25.769+j*.0036], [28.258, -25.769+j*.0036]]) for j in range(10)]
fc = lambda f: {"type": "geojson", "data": {"type": "FeatureCollection", "features": f}}
style = {"version": 8, "sources": {"s": fc(streets), "b": fc(blocks)}, "layers": [
    {"id": "bg", "type": "background", "paint": {"background-color": "#e9e9e6"}},
    {"id": "s", "type": "line", "source": "s", "paint": {"line-color": "#fff", "line-width": 5}},
    {"id": "b", "type": "fill-extrusion", "source": "b", "paint": {"fill-extrusion-color": "#c9c9c6", "fill-extrusion-height": ["get", "h"], "fill-extrusion-opacity": .9}}]}

html = read('public/index.html')
css = read('public/app.css')
html = html.replace('<link rel="stylesheet" href="app.css">', f'<style>{css}</style>')
html = html.replace('<title>BusNow</title>', '<title>BusNow Prototype</title>\n<meta name="claude:search" content="A demo of a minimal bus commuter app with a tilted 3D map, bus icons, simulated live positions, a student view, a timetable and an operator control tab.">')
html = re.sub(r'<p class="mute"><a href="privacy.html">Privacy</a></p>', '<p class="mute">Demo: sample routes, made-up map, simulated buses (sped up).</p>', html)
html = html.replace('<button data-tab="times">Times</button>', '<button data-tab="times">Times</button><button id="ctlbtn">Control</button>')
html = html.replace('<div id="info">Connecting…</div>', '<div id="info">Connecting…</div>\n  <div id="ctl" hidden><p class="mute">Operator demo. In the real app this needs a staff login.</p><div id="fleet"></div><input id="msg" maxlength="200" placeholder="Service notice" aria-label="Service notice"><p style="margin-top:8px"><button class="main" id="postbtn">Post notice</button></p></div>')

stand_in = '''
window.MAP_STYLE = __STYLE__;
(() => {
  const routes = __ROUTES__, state = { notice: '', status: {} }, streams = [];
  const buses = routes.flatMap(r => r.buses.map((id, n) => ({ id, r, x: n * 1.5 + .4 })));
  const snap = () => ({ notice: state.notice, buses: buses.map(b => {
    const s = state.status[b.id] || {}, p = b.r.path, i = Math.floor(b.x), t = b.x - i;
    return { id: b.id, route: b.r.id, late: s.late || 0, off: !!s.off, speed: null,
      pos: s.off ? null : [p[i][0] + (p[i+1][0] - p[i][0]) * t, p[i][1] + (p[i+1][1] - p[i][1]) * t] };
  }) });
  const push = () => { streams.forEach(s => s.onmessage?.({ data: JSON.stringify(snap()) })); fleet(); };
  function fleet() {
    const box = document.getElementById('fleet'), data = snap().buses;
    if (!box.children.length) data.forEach(b => {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = '<span></span><span><button data-a="late">+5</button> <button data-a="stop"></button></span>';
      row.querySelectorAll('button').forEach(x => x.onclick = () => {
        const s = state.status[b.id] ||= { late: 0, off: false };
        if (x.dataset.a === 'late') s.late = (s.late + 5) % 25; else s.off = !s.off;
        push();
      });
      box.append(row);
    });
    data.forEach((b, i) => {
      box.children[i].firstChild.textContent = `Bus ${b.id} · ${b.off ? 'stopped' : b.late ? '+' + b.late + ' min' : 'on time'}`;
      box.children[i].querySelector('[data-a=stop]').textContent = b.off ? 'Start' : 'Stop';
    });
  }
  window.fetch = async () => ({ json: async () => ({ routes }) });
  window.EventSource = class { constructor() { streams.push(this); setTimeout(push); } };
  setInterval(() => { buses.forEach(b => b.x = (b.x + .012) % (b.r.path.length - 1)); push(); }, 1000);
  const $ = id => document.getElementById(id);
  const control = on => { $('ctl').hidden = !on; ['route','stop','info'].forEach(i => $(i).style.display = on ? 'none' : ''); $('ctlbtn').classList.toggle('on', on); };
  $('ctlbtn').onclick = () => { control(true); document.querySelectorAll('[data-tab]').forEach(x => x.classList.remove('on')); };
  document.querySelectorAll('[data-tab]').forEach(x => x.addEventListener('click', () => control(false)));
  $('postbtn').onclick = () => { state.notice = $('msg').value.trim(); push(); };
})();
'''.replace('__STYLE__', json.dumps(style, separators=(',', ':'))).replace('__ROUTES__', json.dumps(routes))
html = html.replace('<script src="rider.js"></script>', f'<script>{stand_in}</script>\n<script>{read("public/rider.js")}</script>')
(root / 'demo/demo.html').write_text(html)
