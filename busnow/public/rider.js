const $ = id => document.getElementById(id);
const started = Date.now();
let routes = [], data = { buses: [], notice: '' }, tab = 'ride', map, mapMode = '3d', online = true;
const markers = new Map();
let pin;
const route = () => routes.find(r => r.id === $('route').value);

// Distance in km between two [lng, lat] points (flat-earth approximation, fine at city scale)
const km = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]) * 111.32;
// How far along the route loop a point is, in km
function along(path, p) {
  let done = 0, best = { off: Infinity, at: 0 };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], c = Math.cos(a[1] * Math.PI / 180);
    const dx = (b[0] - a[0]) * c, dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * c * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const off = km(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]), len = km(a, b);
    if (off < best.off) best = { off, at: done + len * t };
    done += len;
  }
  return { at: best.at, total: done };
}
function el(tag, text, cls) { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; }
function setMapMode(mode) {
  mapMode = mode;
  document.querySelectorAll('[data-map-mode]').forEach(btn => {
    const active = btn.dataset.mapMode === mode;
    btn.classList.toggle('on', active); btn.setAttribute('aria-pressed', String(active));
  });
  if (map) map.easeTo({ pitch: mode === '3d' ? 55 : 0, bearing: mode === '3d' ? -15 : 0, duration: 350 });
}

function render() {
  const r = route(); if (!r) return;
  $('notice').hidden = !data.notice; $('notice').textContent = data.notice;
  $('stop').hidden = tab === 'times';
  const stop = r.stops[$('stop').value], out = [];
  if (!online) out.push(el('p', 'Connection lost. Positions may be out of date.', 'mute'));
  if (tab === 'times') {
    const min = s => +s.split(':')[0] * 60 + +s.split(':')[1];
    const hhmm = t => String(t / 60 | 0).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    const n = min(new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Johannesburg' }));  // always South African time
    out.push(el('p', 'Times may differ on weekends and public holidays.', 'mute'));
    out.push(el('p', `Departures from ${r.stops[0].name}. Goes to: ${r.stops.slice(1).map(s => s.name).join(', ')}`, 'mute'));
    let count = 0;
    for (let t = min(r.first); t <= min(r.last) && count < 6; t += r.every) if (t >= n) { out.push(el('div', hhmm(t), 'row')); count++; }
    if (!count) out.push(el('div', `No more buses today. First bus ${r.first}.`, 'row'));
  } else {
    const list = data.buses.filter(b => b.route === r.id && b.pos).map(b => {
      const s = along(r.path, stop.at), p = along(r.path, b.pos);
      const d = (s.at - p.at + s.total) % s.total;
      const speed = b.speed > 3 ? b.speed * 3.6 : 22;   // GPS gives metres per second
      return { ...b, d, min: Math.ceil(d / speed * 60) + b.late };
    }).sort((a, b) => a.min - b.min);
    if (!list.length) out.push(el('p', 'No live bus on this route right now. Check Times.'));
    else {
      const b = list[0];
      out.push(el('div', `Nearest bus to ${stop.name}`, 'mute'), el('div', b.d < .1 ? 'Arriving' : `${b.min} min`, 'big'),
        el('div', `Bus ${b.id} · ${b.d.toFixed(1)} km away · ${b.late ? `delayed ${b.late} min` : 'no delay reported'}`));
      list.slice(1).forEach(x => out.push(el('div', `Next: bus ${x.id} in ${x.min} min`, 'row')));
    }
    if (tab === 'student') {
      out.push(el('h3', 'Student buses within 2 km of this stop'));
      const near = data.buses.filter(b => b.pos && routes.find(x => x.id === b.route).student && km(b.pos, stop.at) <= 2);
      near.forEach(b => out.push(el('div', `Bus ${b.id} · ${km(b.pos, stop.at).toFixed(1)} km`, 'row')));
      if (!near.length) out.push(el('p', 'None nearby right now.', 'mute'));
    }
  }
  $('info').replaceChildren(...out);
  drawBuses();
}

function drawBuses() {
  if (!map) return;
  if (tab === 'times') pin?.remove();
  else {
    if (!pin) pin = new maplibregl.Marker({ color: '#111' });
    pin.setLngLat(route().stops[$('stop').value].at).addTo(map);
    pin.getElement().title = 'Your stop';
  }
  const show = new Map(data.buses.filter(b => b.pos && (tab === 'student' ? routes.find(r => r.id === b.route).student : b.route === route().id)).map(b => [b.id, b]));
  markers.forEach((m, id) => { if (!show.has(id)) { m.remove(); markers.delete(id); } });
  show.forEach((b, id) => {
    if (markers.has(id)) return markers.get(id).setLngLat(b.pos);
    const e = el('div', '', 'bus'), color = routes.find(r => r.id === b.route).color;
    e.innerHTML = '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M6 2h12a3 3 0 0 1 3 3v12h-2v3h-3v-3H8v3H5v-3H3V5a3 3 0 0 1 3-3zM5 6v5h14V6zm2 7.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm10 0a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z"/></svg>';
    const tag = el('span', id); e.firstChild.style.background = tag.style.background = color; e.append(tag);
    e.title = `Bus ${id}`;
    markers.set(id, new maplibregl.Marker({ element: e }).setLngLat(b.pos).addTo(map));
  });
}
function drawRoute() {
  if (!map?.getSource('route')) return;
  const r = route();
  map.getSource('route').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: r.path } });
  map.setPaintProperty('line', 'line-color', r.color);
  const b = new maplibregl.LngLatBounds(); r.path.forEach(p => b.extend(p));
  map.fitBounds(b, { pitch: mapMode === '3d' ? 55 : 0, bearing: mapMode === '3d' ? -15 : 0, padding: { top: 60, left: 40, right: 40, bottom: innerHeight * .55 + 20 } });
}
function fill() {
  const list = routes.filter(r => tab === 'times' || r.student === (tab === 'student'));
  const old = $('route').value;
  $('route').replaceChildren(...list.map(r => new Option(`${r.id} · ${r.name}`, r.id)));
  if (list.some(r => r.id === old)) $('route').value = old;
  stops();
}
function stops() {
  if (!route()) return $('info').replaceChildren(el('p', 'No routes here yet.'));
  $('stop').replaceChildren(...route().stops.map((s, i) => new Option(s.name, i))); drawRoute(); render(); }

new ResizeObserver(() => document.body.style.setProperty('--sheet', $('sheet').offsetHeight + 'px')).observe($('sheet'));
document.querySelectorAll('[data-tab]').forEach(btn => btn.onclick = () => {
  tab = btn.dataset.tab;
  document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === btn));
  fill();
});
$('route').onchange = stops; $('stop').onchange = render;
document.querySelectorAll('[data-map-mode]').forEach(btn => btn.onclick = () => setMapMode(btn.dataset.mapMode));

(async () => {
  const cfg = await (await fetch('/api/config')).json();
  routes = cfg.routes; routes.forEach(r => r.path ||= [...r.stops, r.stops[0]].map(s => s.at));
  fill();
  if (!window.maplibregl) $('top').append(el('div', 'Map unavailable. Check your connection and reload.', 'mute'));
  else try {
    map = new maplibregl.Map({ container: 'map', style: window.MAP_STYLE || 'https://tiles.openfreemap.org/styles/liberty', center: routes[0].stops[0].at, zoom: 13, pitch: mapMode === '3d' ? 55 : 0, bearing: mapMode === '3d' ? -15 : 0 });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.on('load', () => {
      map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'line', type: 'line', source: 'route', paint: { 'line-width': 5 } });
      drawRoute(); drawBuses();
    });
  } catch { map = undefined; $('top').append(el('div', 'Map unavailable on this device.', 'mute')); }
  const stream = new EventSource('/api/stream');
  stream.onmessage = e => { online = true; data = JSON.parse(e.data); render(); };
  stream.onerror = () => { online = false; render(); };
  setTimeout(() => $('splash').classList.add('gone'), Math.max(0, 1500 - (Date.now() - started)));
})().catch(() => { $('splash').classList.add('gone'); $('info').textContent = 'Could not reach the server. Reload to try again.'; });
