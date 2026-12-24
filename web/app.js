// SC MFD Companion: the displays. Each display shows one page, picked with the keys under it.
(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const n0 = (x) => (x == null || Number.isNaN(x) ? '–' : Math.round(x).toLocaleString('en-US'));
const n1 = (x, d = 1) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d));
const pc = (r) => (r == null ? '–' : Math.round(clamp(r) * 100) + '%');
const up = (s) => (s ? String(s).replace(/_/g, ' ').toUpperCase() : '–');
const low = (r, w = 0.5, c = 0.25) => (r == null ? '' : r <= c ? 'crit' : r <= w ? 'warn' : '');
function dist(m) {
  if (m == null) return '–';
  const a = Math.abs(m);
  if (a < 1e3) return Math.round(m) + ' m';
  if (a < 1e6) return (m / 1e3).toFixed(1) + ' km';
  if (a < 1e9) return (m / 1e6).toFixed(2) + ' Mm';
  return (m / 1e9).toFixed(2) + ' Gm';
}
function dur(sec) {
  if (sec == null) return '–';
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
const hm = (sec) => { const m = Math.round(sec / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' m'; };
const clock = (t) => new Date(t).toLocaleTimeString('en-US', { hour12: false });
const day = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + new Date(t).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });

// ── Small pieces of display ──
const bar = (label, r, text, lv = '') => `<div class="bar ${lv}"><span class="lbl">${label}</span><span class="track"><span class="fill" style="width:${(clamp(r ?? 0) * 100).toFixed(1)}%"></span></span><span class="val ${lv}">${text ?? pc(r)}</span></div>`;
const kv = (k, v, cls = '') => `<div class="kv"><span>${k}</span><span class="${cls}">${v}</span></div>`;
const lamp = (label, cls = '', sub = '') => `<div class="lamp ${cls}">${label}${sub ? `<i>${sub}</i>` : ''}</div>`;
const chip = (label, cls = '') => `<span class="chip ${cls}">${label}</span>`;
const none = (title, text) => `<div class="none"><b>${title}</b>${text}</div>`;
const tile = (label, value, cls = '') => `<div class="tile"><span class="lbl">${label}</span><b class="${cls}">${value}</b></div>`;
function arc(cx, cy, r, a0, a1) {   // degrees, 0 = up, clockwise
  const p = (a) => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}
const LV = { crit: 'var(--crit)', warn: 'var(--warn)', '': 'var(--data)' };
// A round gauge for a reading between 0 and 1. No reading, or lv 'off', draws it unlit.
function dial(label, r, lv = '', text) {
  const off = r == null || lv === 'off', col = off ? 'var(--faint)' : LV[lv] || 'var(--data)', a = -130 + 260 * clamp(r ?? 0);
  const nx = 60 + 40 * Math.sin(a * Math.PI / 180), ny = 62 - 40 * Math.cos(a * Math.PI / 180);
  return `<svg viewBox="0 0 120 112"><path d="${arc(60, 62, 44, -130, 130)}" fill="none" stroke="#333" stroke-width="6"/>${r == null ? '' : `<path d="${arc(60, 62, 44, -130, Math.max(a, -129.5))}" fill="none" stroke="${col}" stroke-width="6"/>
    <line x1="60" y1="62" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#f2f2f2" stroke-width="3"/>`}
    <rect x="32" y="70" width="56" height="24" fill="#000" stroke="${col}" stroke-width="1.5"/><text x="60" y="88" font-size="17" fill="${col}" text-anchor="middle" font-weight="700">${text ?? (r == null ? '–' : Math.round(clamp(r) * 100))}</text>
    <text x="60" y="108" font-size="11" text-anchor="middle">${label}</text></svg>`;
}

function notLive(s) {
  if (!s) return none('NO DATA', 'Waiting for the companion app');
  const text = { offline: 'Waiting for the game. Start Star Citizen, or check the address on the SETUP page.', no_passphrase: 'Enter the game passphrase on the SETUP page.',
    bad_passphrase: 'The game refused the passphrase. Enter the current one on the SETUP page.', menu: 'Game connected. Waiting for you to enter the universe.' }[s.status];
  return text ? none(s.status === 'menu' ? 'STANDBY' : 'NOT CONNECTED', text) : null;
}
const noShip = () => none('NO VEHICLE', 'Shown while you are in a ship or ground vehicle');

// ── Pages ──
const PAGES = {};

// The primary flight display: speed tape, compass rose, altitude tape.
// The compass needs a planet for its north. In open space the game keeps sending the last heading, frozen,
// so the compass is only drawn while the game sends an altitude, which it does only near a planet.
const headingLost = (i) => i.alt == null;
const itemName = (n) => String(n || '').replace(/_\d{6,}$/, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
// The game sends one door state for the whole vehicle, and it reads "opened" when any door is open, interior
// ones included. It cannot tell an open cabin door from an open ramp, so this is a plain note, never a caution.
const doorFlag = (V) => (V.doors ? chip(V.doors.open === 'opened' ? 'A DOOR IS OPEN' : V.doors.lock === 'locked' ? 'DOORS CLOSED · LOCKED' : 'DOORS CLOSED', 'w') : '');
function pfd(s, ground) {
  const V = s.veh, i = V.ins, q = V.qt, W = 900, H = 770, cy = 385, hh = 290;
  const tape = (x, w, val, step, px, every, fmt, side) => {
    let o = `<rect x="${x}" y="${cy - hh}" width="${w}" height="${hh * 2}" fill="#0c0c0c" stroke="#5a5a5a" stroke-width="2"/>`;
    if (val == null) return o + `<text x="${x + w / 2}" y="${cy + 6}" font-size="18" text-anchor="middle">NO DATA</text>`;
    const lo = Math.floor((val - hh / px) / step) * step;
    for (let v = lo; v <= val + hh / px; v += step) {
      const y = cy - (v - val) * px; if (y < cy - hh + 2 || y > cy + hh - 2 || v < 0) continue;
      const major = Math.round(v / step) % every === 0, tx = side === 'l' ? x + w : x, dir = side === 'l' ? -1 : 1;
      o += `<line x1="${tx}" x2="${tx + dir * (major ? 18 : 10)}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#f2f2f2" stroke-width="2"/>`;
      if (major && Math.abs(y - cy) > 30) o += `<text x="${tx + dir * 26}" y="${(y + 6).toFixed(1)}" font-size="18" fill="#f2f2f2" text-anchor="${side === 'l' ? 'end' : 'start'}">${fmt(v)}</text>`;
    }
    return o;
  };
  const km = i.alt != null && i.alt >= 20000;
  let o = tape(40, 110, i.speed, 10, 2.2, 5, (v) => Math.round(v), 'l');
  o += `<path d="M30 ${cy - 22}h96l22 22l-22 22h-96z" fill="#000" stroke="#f2f2f2" stroke-width="2.5"/><text x="118" y="${cy + 11}" font-size="30" fill="var(--data)" text-anchor="end" font-weight="700">${n0(i.speed)}</text>
    <text x="95" y="${cy - hh - 12}" font-size="15" text-anchor="middle">SPEED M/S</text>
    <text x="95" y="${cy + hh + 28}" font-size="17" text-anchor="middle" fill="${i.boost && i.boost.critical ? 'var(--warn)' : i.boost && i.boost.engaged ? 'var(--data)' : '#f2f2f2'}">BOOST ${i.boost ? pc(i.boost.reserves) : '–'}</text>`;
  if (!ground) o += i.alt == null ? tape(750, 110, null) : km ? tape(750, 110, i.alt / 1000, 1, 20, 5, (v) => Math.round(v), 'r') : tape(750, 110, i.alt, 100, 0.2, 5, (v) => Math.round(v), 'r');
  if (!ground) o += `<text x="805" y="${cy - hh - 12}" font-size="15" text-anchor="middle">ALT ${km ? 'KM' : 'M'}</text>`;
  if (!ground && i.alt != null) o += `<path d="M870 ${cy - 22}h-96l-22 22l22 22h96z" fill="#000" stroke="#f2f2f2" stroke-width="2.5"/><text x="862" y="${cy + 11}" font-size="${km ? 30 : 26}" fill="var(--data)" text-anchor="end" font-weight="700">${km ? (i.alt / 1000).toFixed(1) : n0(i.alt)}</text>
    <text x="805" y="${cy + hh + 28}" font-size="17" text-anchor="middle" fill="#f2f2f2">${i.vs > 0.5 ? '▲' : i.vs < -0.5 ? '▼' : '◆'} ${n0(Math.abs(i.vs))} M/S</text><text x="805" y="${cy + hh + 50}" font-size="15" text-anchor="middle">RADAR ${dist(i.ralt).toUpperCase()}</text>`;
  // Compass rose: turns under a fixed pointer.
  const cx = 450, R = 232, P = (r, a) => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)];
  const lost = headingLost(i), ink = '#f2f2f2';
  let rose = '';
  for (let d = 0; d < 360; d += 5) {
    const major = d % 30 === 0, mid = d % 10 === 0, [x0, y0] = P(R, d - i.hdg), [x1, y1] = P(R - (major ? 22 : mid ? 14 : 8), d - i.hdg);
    rose += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="${ink}" stroke-width="${major ? 3 : 2}"/>`;
    if (major) { const [tx, ty] = P(R - 42, d - i.hdg); rose += `<text x="${tx.toFixed(1)}" y="${(ty + 8).toFixed(1)}" font-size="${d % 90 === 0 ? 26 : 20}" fill="${ink}" text-anchor="middle" font-weight="${d % 90 === 0 ? 700 : 400}">${d % 90 === 0 ? 'NESW'[d / 90] : d / 10}</text>`; }
  }
  const gCol = i.g >= 6 ? 'var(--crit)' : i.g >= 4 ? 'var(--warn)' : '#f2f2f2';
  const qt = ground ? ['', 'none'] : !q ? ['NO QUANTUM DRIVE', 'var(--dim)'] : q.state === 'traveling' ? [`QT ${(q.dest || '').toUpperCase()} · ${dur(q.eta)} · ${dist(q.dist).toUpperCase()}`, 'var(--mag)']
    : q.state === 'aligning' ? [`QT ALIGN ${(q.dest || '').toUpperCase()} · SPOOL ${pc(q.spool)} · CAL ${pc(q.cal)}`, 'var(--mag)'] : ['Q-DRIVE ' + up(q.state), 'var(--dim)'];
  o += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="#0a0a0a" stroke="#5a5a5a" stroke-width="2"/>`;
  if (lost) o += `<circle cx="${cx}" cy="${cy}" r="${R - 26}" fill="none" stroke="#242424" stroke-width="2"/><text x="${cx}" y="${cy - R + 70}" font-size="15" text-anchor="middle">NO COMPASS IN OPEN SPACE</text>`;
  else o += `${rose}<path d="M${cx} ${cy - R - 4}l-12 -20h24z" fill="${ink}"/><rect x="${cx - 48}" y="${cy - R - 66}" width="96" height="40" fill="#000" stroke="#f2f2f2" stroke-width="2.5"/><text x="${cx}" y="${cy - R - 37}" font-size="28" fill="var(--data)" text-anchor="middle" font-weight="700">${String(Math.round(i.hdg) % 360).padStart(3, '0')}°</text>`;
  o += `
    <text x="${cx}" y="${cy + 12}" font-size="42" fill="${gCol}" text-anchor="middle" font-weight="700">${n1(i.g)}G</text><text x="${cx}" y="${cy + 38}" font-size="16" text-anchor="middle">PEAK ${n1(i.gmax)}</text>
    <text x="${cx}" y="${cy + R + 62}" font-size="18" fill="${qt[1]}" text-anchor="middle">${esc(qt[0])}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${o}</svg>`;
}

PAGES.FLT = { name: 'PRIMARY FLIGHT', render(s) {
  const V = s.veh; if (!V || !V.ins) return noShip();
  const i = V.ins, D = s.derived, nav = V.mm && V.mm.mode === 'navigation', ground = V.type === 'ground';
  return `<div class="pfd">${pfd(s)}</div>
  <div class="dials">${dial('H2 %', ground ? null : i.h2, low(i.h2, 0.25, 0.1))}${dial('QT FUEL %', i.qf, low(i.qf, 0.25, 0.1))}${dial('BOOST %', i.boost ? i.boost.reserves : null, i.boost && i.boost.critical ? 'warn' : '')}
    ${dial('HULL %', V.hull, low(V.hull))}${dial('SHIELD %', V.shields ? V.shields.level : null, nav ? 'off' : low(V.shields && V.shields.level))}</div>
  <div class="cols c2" style="margin-top:.4em"><div>${kv('Hydrogen use', D.h2PerMin == null ? 'MEASURING' : n1(Math.max(0, D.h2PerMin) * 100, 2) + ' %/MIN')}${kv('Hydrogen lasts', D.h2Minutes ? hm(D.h2Minutes * 60).toUpperCase() : '–')}</div>
    <div>${kv('Air density', n1(i.dens, 2) + ' KG/M³')}${D.impactIn != null && V.landed === false ? kv('Ground in', dur(D.impactIn), D.impactIn < 15 ? 'crit' : 'warn') : kv('Seat mode', up(s.actor.mode))}</div></div>
  <div class="chips flags" style="margin-top:.4em">${chip('LANDED', V.landed ? 'on' : '')}${V.gear ? chip('GEAR ' + up(V.gear), V.gear === 'retracted' ? 'w' : V.gear === 'deployed' ? 'on' : 'warn') : ''}${V.vtol ? chip('VTOL ' + up(V.vtol), V.vtol === 'deployed' ? 'on' : 'w') : ''}
    ${chip('LIGHTS', V.lights ? 'on' : '')}${doorFlag(V)}${chip('BOOST', i.boost && i.boost.engaged ? 'on' : '')}${s.ff && s.ff.shaker > 0.3 ? chip('STALL', 'warn') : ''}</div>`;
} };

// Systems you cannot do without: with the ship powered up, their lamp flashes red when they are off, switched off or knocked out.
const VITAL = ['coolers', 'life_support'];
const ANN = [['pwr', 'POWER'], ['wpn', 'WEAPON'], ['thr', 'THRUST'], ['shld', 'SHIELD'], ['cool', 'COOLER'], ['qdrv', 'Q-DRIVE'], ['radr', 'RADAR'], ['prox', 'PROX'], ['hit', 'HIT'], ['misl', 'MISSILE']];
const POWER = [['powerplants', 'PLANT'], ['engines', 'ENGINE'], ['weapons', 'WEAPON'], ['coolers', 'COOLER'], ['life_support', 'LIFE'], ['gravity_generators', 'GRAVITY'], ['sensors', 'SENSOR'], ['shield_generators', 'SH GEN'], ['shield_emitters', 'SH EMIT']];
const ASSIST = [['coupled', 'COUPLED'], ['cruise_mode', 'CRUISE'], ['speed_limiter', 'LIMITER'], ['g_safe', 'G-SAFE'], ['esp', 'ESP'], ['stability', 'STABILITY'], ['gravity_compensation', 'GRAV CMP'],
  ['wind_compensation', 'WIND CMP'], ['proximity_assist', 'PROX'], ['proximity_assist_landing', 'PROX LDG'], ['command_behaviour', 'CMD BHV'], ['core', 'IFCS CORE']];
const annLamp = (label, st) => {
  if (!st || st === 'nominal') return lamp(label, '', 'OK');
  if (st === 'off') return lamp(label, 'en', 'OFF');
  return lamp(label, (st.startsWith('major') ? 'crit' : 'warn') + (st.endsWith('flashing') ? ' flash' : ''), st.startsWith('major') ? 'MAJOR' : 'MINOR');
};

function shieldSvg(V) {
  const f = V.shields ? V.shields.faces : [], nav = V.mm && V.mm.mode === 'navigation';
  const col = (r) => (nav ? 'var(--faint)' : LV[low(r)]);
  const spans = f.length >= 4 ? [[-40, 40], [140, 220], [230, 310], [50, 130]] : f.length === 2 ? [[-85, 85], [95, 265]] : f.length === 1 ? [[-179.9, 179.9]] : [];
  const lab = [[100, 14], [100, 196], [12, 104], [188, 104]];
  let out = '';
  spans.forEach(([a, b], k) => {
    out += `<path d="${arc(100, 100, 78, a, b)}" fill="none" stroke="#262626" stroke-width="9"/><path d="${arc(100, 100, 78, a, b)}" fill="none" stroke="${col(f[k])}" stroke-width="9" opacity="${0.25 + 0.75 * clamp(f[k])}"/>`;
    if (f.length > 1) out += `<text x="${lab[k][0]}" y="${lab[k][1]}" font-size="11" text-anchor="middle" fill="var(--text)">${Math.round(clamp(f[k]) * 100)}</text>`;
  });
  const hull = V.hull, hc = hull == null ? 'var(--faint)' : LV[low(hull)];
  const shape = V.type === 'ground' ? '<rect x="80" y="62" width="40" height="76" rx="8"/>' : '<path d="M100 48 L116 92 L140 122 L116 124 L110 146 L90 146 L84 124 L60 122 L84 92Z"/>';
  return `<svg class="gauge" viewBox="0 0 200 204">${out}<g fill="${hc}" fill-opacity=".16" stroke="${hc}" stroke-width="2" stroke-linejoin="round">${shape}</g>
    <text x="100" y="112" font-size="15" text-anchor="middle" fill="var(--text)" font-weight="600">${hull == null ? '' : Math.round(hull * 100) + '%'}</text></svg>`;
}

// ── Ship panels ──
const lampGrid = (title, cols, html) => `<div><h3>${title}</h3><div class="lamps" style="grid-template-columns:repeat(${cols},1fr);margin-top:.3em">${html}</div></div>`;
const warnPanel = (V, only) => lampGrid('Warning panel', only ? only.length : 5, V.ann ? ANN.filter(([k]) => !only || only.includes(k)).map(([k, l]) => annLamp(l, V.ann[k])).join('') : '<span class="dim">Not fitted</span>');
const powerPanel = (V) => lampGrid('Power', 5, V.power ? POWER.map(([k, l]) => lamp(l, V.power[k] ? 'on' : VITAL.includes(k) && V.power.powerplants ? 'crit flash' : '', V.power[k] ? 'ON' : 'OFF')).join('') : '<span class="dim">Not reported</span>');
const assistPanel = (V) => (V.assists ? lampGrid('Flight assists', 4, ASSIST.map(([k, l]) => lamp(l, V.assists[k], V.assists[k] === 'on' ? 'ACTIVE' : V.assists[k] === 'en' ? 'ARMED' : 'OFF')).join('')) : '');
const shipHead = (V) => `<div class="row"><div style="min-width:0"><span class="lbl">${esc(V.maker || up(V.type))}</span><div class="mid">${esc(V.name)}</div></div><div class="chips">${chip(up(V.type), 'info')}${V.mm ? chip(up(V.mm.mode), V.mm.spooled ? 'info' : 'warn') : ''}</div></div>`;
function integrity(V) {
  const nav = V.mm && V.mm.mode === 'navigation', sh = V.shields;
  return `<div>${bar('Hull', V.hull, pc(V.hull), low(V.hull))}${sh ? bar('Shields', sh.level, nav ? 'NAV' : pc(sh.level), nav ? 'off' : low(sh.level)) : ''}</div>`;
}
const wide = 'grid-template-columns: minmax(0,.8fr) minmax(0,1.2fr); margin-top:.6em';

// Everything about the vehicle's condition: for flying, driving and riding along.
PAGES.SYS = { name: 'SHIP SYSTEMS', render(s) {
  const V = s.veh; if (!V) return noShip();
  // A ground vehicle has no shields to draw and no flight assists: its few readings get the full width instead.
  if (V.type === 'ground' && !V.shields) return `${shipHead(V)}<div class="stack" style="margin-top:.6em">${integrity(V)}${warnPanel(V)}${powerPanel(V)}</div>`;
  return `${shipHead(V)}<div class="cols grow" style="${wide}">
    <div class="stack"><div class="grow" style="display:flex">${shieldSvg(V)}</div>${integrity(V)}</div>
    <div class="stack">${warnPanel(V)}${powerPanel(V)}${V.type === 'ground' ? '' : assistPanel(V)}</div></div>`;
} };

// What is hitting you and what is left: for a fight.
PAGES.DEF = { name: 'DEFENSE', render(s) {
  const V = s.veh; if (!V) return noShip();
  const W = s.wpn;
  return `<div class="grow" style="display:flex">${shieldSvg(V)}</div>${integrity(V)}
  <div style="margin-top:.5em">${warnPanel(V, ['hit', 'misl', 'shld', 'thr'])}</div>
  <div class="cols c2" style="margin-top:.6em"><div class="box"><span class="lbl">Decoys</span><div class="mid ${W && W.decoy === 0 ? 'crit' : ''}">${W ? W.decoy ?? '–' : '–'}</div></div>
    <div class="box"><span class="lbl">Noise</span><div class="mid ${W && W.noise === 0 ? 'crit' : ''}">${W ? W.noise ?? '–' : '–'}</div></div></div>`;
} };

// Faults, power and assists, without the hull picture: sits beside DEFENSE in a fight.
PAGES.STA = { name: 'SHIP STATUS', render(s) {
  const V = s.veh; if (!V) return noShip();
  return `${shipHead(V)}<div class="stack" style="margin-top:.6em">${warnPanel(V)}${powerPanel(V)}${V.type === 'ground' ? '' : assistPanel(V)}</div>`;
} };

const WSET = [['gimbals_locked', 'GIMBALS LOCKED'], ['staggered_fire', 'STAGGERED FIRE'], ['precision_lines', 'PRECISION LINES'], ['use_lag_pips', 'LAG PIPS'], ['use_single_pips', 'SINGLE PIP'],
  ['use_fading_pips', 'FADING PIPS'], ['magnified_ui', 'MAGNIFIED UI'], ['fallback_convergence_distance', 'FALLBACK CONVERGENCE']];
PAGES.WPN = { name: 'WEAPONS', render(s) {
  const W = s.wpn; if (!s.veh) return noShip(); if (!W) return none('NO WEAPON CONTROLS', 'Shown from a seat that controls weapons');
  const rows = W.list.map((w) => `<tr><td>${esc(itemName(w.n))}</td><td>${chip('PWR', w.p ? 'on' : '')}</td><td>${chip(w.r ? 'READY' : 'HOLD', w.r ? 'on' : 'warn')}</td><td>${chip(w.in ? 'IN GROUP' : 'OUT', w.in ? 'info' : '')}</td></tr>`).join('');
  return `<div class="row"><div style="min-width:0"><span class="lbl">Weapon group ${W.presetIndex + 1}${s.actor.mode ? ' · ' + up(s.actor.mode) + ' MODE' : ''}</span><div class="mid">${esc(W.preset || '–')}</div></div>
    <div class="chips">${s.turret ? chip('TURRET', 'info') + chip('NIGHT VISION', s.turret.lightAmp ? 'on' : '') : ''}</div></div>
  <div class="scroll" style="margin-top:.6em"><table><thead><tr><th>Weapon</th><th>Power</th><th>State</th><th>Group</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="dim">No weapons on this seat</td></tr>'}</tbody></table></div>
  ${bar('Firing', s.ff ? s.ff.gunfire : 0, s.ff && s.ff.gunfire > 0.05 ? 'FIRE' : '', s.ff && s.ff.gunfire > 0.05 ? 'warn' : '')}
  <div class="chips" style="margin-top:.4em">${W.settings ? WSET.map(([k, l]) => chip(l, W.settings[k] ? 'on' : '')).join('') : ''}</div>`;
} };

// ── Where you are, and where you are going ──
function placeHead(A) {
  const L = A.loc, here = L.path[L.path.length - 1];
  return `<span class="lbl">${L.path.length > 1 ? L.path.slice(0, -1).map(esc).join(' › ') : 'Location'}</span><div class="big" style="font-size:2em">${esc(here || 'Unknown space')}</div>
  <div class="chips" style="margin:.5em 0">${chip(L.armistice ? 'ARMISTICE ZONE' : 'NO ARMISTICE', L.armistice ? 'on' : 'warn')}${chip('LAW: ' + esc(up(L.jurisdiction || 'none')), 'info')}${chip('CRIMESTAT ' + A.crime, A.crime ? 'warn' : '')}</div>`;
}
const surroundings = (A) => `${kv('Outside temp', n1(A.env.temp) + ' °C')}${kv('Air', A.env.breathable ? 'BREATHABLE' : 'NOT BREATHABLE', A.env.breathable ? 'ok' : 'warn')}${kv('Radiation', n1(A.env.rad, 2), A.env.rad > 0 ? 'warn' : '')}
  ${kv('Gravity', n1(A.gravity, 2) + ' G')}${kv('Pressure', n0(A.pressure * 1013.25) + ' hPa')}`;

// The trip: for the pilot and for anyone riding along.
PAGES.ROUTE = { name: 'ROUTE', render(s) {
  const A = s.actor, V = s.veh; if (!V) return noShip();
  const q = V.qt;
  let qt = '<p class="dim">This vehicle has no quantum drive.</p>';
  if (q) {
    const going = q.state === 'aligning' || q.state === 'traveling';
    qt = kv('Quantum drive', up(q.state), going ? 'mag' : '') + kv('Destination', esc(q.dest || '–'), q.dest ? 'mag' : '');
    qt += q.state === 'traveling' ? kv('Arrival in', dur(q.eta)) + kv('Distance left', dist(q.dist)) : bar('Spool', q.spool) + bar('Calibrate', q.cal);
    if (V.ins && V.ins.qf != null) qt += bar('Quantum fuel', V.ins.qf, pc(V.ins.qf), low(V.ins.qf, 0.25, 0.1));
  }
  return `${placeHead(A)}<div class="box grow"><span class="lbl">Quantum travel</span>${qt}</div>`;
} };

// The place itself: for when you are in it, on foot or working.
PAGES.LOC = { name: 'LOCATION', render(s) {
  const A = s.actor;
  return `${placeHead(A)}<div class="box grow"><span class="lbl">Outside</span>${surroundings(A)}</div>`;
} };

const INTOX = ['SOBER', 'MILD', 'INTOXICATED', 'OVERDOSED'];
PAGES.VIT = { name: 'VITALS', render(s) {
  const A = s.actor, t = A.temp, tLv = t == null ? '' : t <= 35 || t >= 39 ? 'crit' : t <= 35.5 || t >= 38 ? 'warn' : '';
  const hrLv = A.hr >= 170 || (A.hr > 0 && A.hr < 45) ? 'warn' : '';
  return `<div class="row"><div style="min-width:0"><span class="lbl">${up(A.loco)}${A.seat ? ' · ' + esc(A.seat) : ''}</span><div class="mid">${esc(A.name || 'Pilot')}</div></div>
    <div class="chips">${A.down ? chip('DOWN', 'warn') : chip('ACTIVE', 'on')}</div></div>
  <div class="dials" style="margin-top:.5em">${dial('HEALTH %', A.health && A.health.r, low(A.health && A.health.r))}${dial('BLOOD O2 %', A.oxygen && A.oxygen.r, low(A.oxygen && A.oxygen.r))}${dial('HUNGER %', A.hunger && A.hunger.r, low(A.hunger && A.hunger.r, 0.25, 0.1))}${dial('THIRST %', A.thirst && A.thirst.r, low(A.thirst && A.thirst.r, 0.25, 0.1))}</div>
  <div class="cols c3 grow" style="margin-top:.7em"><div class="box"><span class="lbl">Heart rate</span><div class="big ${hrLv}">${n0(A.hr)}<small>BPM</small></div></div>
    <div class="box"><span class="lbl">Body temp</span><div class="big ${tLv}">${n1(t)}<small>°C</small></div></div>
    <div class="box"><span class="lbl">Drugs</span><div class="mid ${A.intox >= 2 ? 'crit' : A.intox ? 'warn' : ''}" style="margin-top:.5em">${INTOX[A.intox] || 'SOBER'}</div></div></div>`;
} };

// The job and the money.
PAGES.CON = { name: 'CONTRACT', render(s) {
  const A = s.actor, C = A.contract, S = s.session, D = s.derived, left = D.contractLeft;
  const contract = C ? `<div class="mid">${esc(C.title)}</div><p class="dim" style="font-size:.86em">${esc(C.giver || '')}</p>
      <p style="margin:.4em 0">${esc(C.objective || 'No active objective')}</p>${bar('Objectives', C.total ? C.done / C.total : 0, Math.min(C.done, C.total) + ' / ' + C.total)}
      ${left != null ? kv('Time left', dur(left), left < 300 ? 'crit' : left < 900 ? 'warn' : '') : ''}` : '<p class="dim">No contract is being tracked.</p>';
  return `<div class="box grow"><span class="lbl">Tracked contract</span>${contract}</div>
  <div class="box" style="margin-top:.7em"><span class="lbl">aUEC</span><div class="row"><div class="mid">${n0(A.uec)}</div><div class="mid ${D.uecNet > 0 ? 'ok' : D.uecNet < 0 ? 'warn' : 'dim'}">${(D.uecNet >= 0 ? '+' : '−') + n0(Math.abs(D.uecNet))}<small>SESSION</small></div></div>
    ${kv('Earned', n0(S.uecEarned))}${kv('Spent', n0(S.uecSpent))}${kv('Per hour', D.uecPerHour == null ? '–' : n0(D.uecPerHour))}</div>`;
} };

const TIME = [['pilot', 'Flying', 'var(--data)'], ['quantum', 'Quantum', 'var(--mag)'], ['crew', 'Crew', 'var(--info)'], ['foot', 'On foot', 'var(--warn)'], ['eva', 'EVA', 'var(--text)']];
PAGES.SES = { name: 'THIS SESSION', render(s) {
  const S = s.session, total = Object.values(S.time).reduce((a, b) => a + b, 0) || 1;
  return `<span class="lbl">Running for ${dur((s.t - S.startedAt) / 1000)}</span>
  <div class="split">${TIME.filter(([k]) => S.time[k] >= 1).map(([k, , c]) => `<i style="flex:${S.time[k] / total};background:${c}"></i>`).join('')}</div>
  <div class="chips">${TIME.filter(([k]) => S.time[k] >= 1).map(([k, l, c]) => `<span class="chip w"><span style="color:${c}">■</span> ${l} ${dur(S.time[k])}</span>`).join('')}</div>
  <div class="cols c3" style="margin-top:.6em">${tile('Contracts', S.contracts)}${tile('Flights', S.flights)}${tile('Ships', Object.keys(S.ships).length)}${tile('Jumps', S.jumps)}${tile('Quantum', dist(S.qtDistance))}${tile('Flown', dist(S.flown))}
    ${tile('Top speed', n0(S.topSpeed) + ' m/s')}${tile('Peak G', n1(S.maxG))}${tile('Hits taken', S.hits)}${tile('Missile warn', S.missiles)}${tile('Downed', S.downs, S.downs ? 'warn' : '')}${tile('Deaths', S.deaths, S.deaths ? 'crit' : '')}</div>`;
} };

// Driving: speed and heading, no altitude or quantum.
PAGES.DRV = { name: 'DRIVE', render(s) {
  const V = s.veh; if (!V || !V.ins) return noShip();
  const i = V.ins;
  return `<div class="pfd">${pfd(s, true)}</div>
  <div class="dials">${dial('HULL %', V.hull, low(V.hull))}${V.shields ? dial('SHIELD %', V.shields.level, low(V.shields.level)) : ''}${i.boost ? dial('BOOST %', i.boost.reserves, i.boost.critical ? 'warn' : '') : ''}${i.qf == null && !i.h2 ? '' : dial('FUEL %', i.h2, low(i.h2, 0.25, 0.1))}</div>
  <div class="chips flags" style="margin-top:.4em">${chip('LIGHTS', V.lights ? 'on' : '')}${doorFlag(V)}${chip('BOOST', i.boost && i.boost.engaged ? 'on' : '')}</div>`;
} };

PAGES.LOG = { name: 'EVENT LOG', needsLive: false, render() {
  if (!store.log.length) return none('NOTHING YET', 'Jumps, contracts, damage and more are listed here as they happen');
  return `<div class="scroll">${store.log.slice(-200).reverse().map((e) => `<div class="logrow"><time>${clock(e.t)}</time><span class="k ${e.kind}">${e.kind}</span><span>${esc(e.text)}</span></div>`).join('')}</div>`;
} };

// One line per chart, one scale per chart. Hover any chart to read every chart at that moment.
const SERIES = [['speed', 'Speed', 'm/s', 0], ['alt', 'Altitude', 'm', 0], ['hull', 'Hull', '%', 1], ['shield', 'Shields', '%', 1], ['g', 'G-force', 'G', 0], ['h2', 'Hydrogen', '%', 1],
  ['health', 'Health', '%', 1], ['hr', 'Heart rate', 'BPM', 0], ['uec', 'aUEC this session', '', 0], ['fps', 'FPS', '', 0], ['sfps', 'Server FPS', '', 0], ['ping', 'Ping', 'ms', 0]];
function chart(key, label, unit, isPct, pts, t0, t1, hoverT) {
  const val = (p) => (p[key] == null ? null : isPct ? p[key] * 100 : p[key]);
  const ys = pts.map(val).filter((y) => y != null);
  const show = (y) => (y == null ? '–' : key === 'alt' ? dist(y) : (Math.abs(y) >= 100 || isPct ? n0(y) : n1(y)) + (unit && key !== 'alt' ? ' ' + unit : ''));
  let lo = isPct ? 0 : Math.min(0, ...ys), hi = isPct ? 100 : Math.max(...ys, 1);
  if (!isPct && hi - lo < 1e-6) hi = lo + 1;
  const X = (t) => ((t - t0) / (t1 - t0)) * 300, Y = (y) => 76 - ((y - lo) / (hi - lo)) * 70;
  let d = '', pen = false;
  for (const p of pts) { const y = val(p); if (y == null) { pen = false; continue; } d += (pen ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(y).toFixed(1); pen = true; }
  const at = hoverT == null ? pts[pts.length - 1] : pts.reduce((b, p) => (Math.abs(p.t - hoverT) < Math.abs(b.t - hoverT) ? p : b), pts[0] || { t: 0 });
  const cur = at ? val(at) : null;
  return `<div class="chart"><div class="row"><span class="lbl">${label}</span><b>${show(cur)}</b></div>
    <svg viewBox="0 0 300 80" preserveAspectRatio="none" data-t0="${t0}" data-t1="${t1}">
      <line x1="0" x2="300" y1="6" y2="6" stroke="var(--line2)" vector-effect="non-scaling-stroke"/><line x1="0" x2="300" y1="76" y2="76" stroke="var(--line)" vector-effect="non-scaling-stroke"/>
      ${d ? `<path d="${d}" fill="none" stroke="var(--data)" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : ''}
      ${hoverT != null && at ? `<line x1="${X(at.t).toFixed(1)}" x2="${X(at.t).toFixed(1)}" y1="0" y2="80" stroke="var(--text)" stroke-width="1" vector-effect="non-scaling-stroke"/>` : ''}</svg>
    <div class="row lbl"><span>${show(lo)} to ${show(hi)}</span><span>${hoverT != null && at ? clock(at.t) : ''}</span></div></div>`;
}
PAGES.TRD = { name: 'TRENDS', needsLive: false, render(s, pane) {
  const mins = pane.state.mins || 5, set = pane.state.set || 0, now = Date.now(), t0 = now - mins * 60000;
  const pts = store.history.filter((p) => p.t >= t0);
  if (pts.length < 2) return none('COLLECTING', 'Trend lines appear after a few seconds of play');
  const pick = SERIES.slice(set * 6, set * 6 + 6);
  return `<div class="row" style="margin-bottom:.4em"><span class="seg">${[5, 15, 60].map((m) => `<button data-act="mins" data-v="${m}" class="${m === mins ? 'on' : ''}">${m} MIN</button>`).join('')}</span>
    <span class="seg">${['FLIGHT', 'PILOT · PC'].map((l, k) => `<button data-act="set" data-v="${k}" class="${k === set ? 'on' : ''}">${l}</button>`).join('')}</span></div>
  <div class="charts">${pick.map(([k, l, u, p]) => chart(k, l, u, p, pts, t0, now, pane.state.hoverT)).join('')}</div>`;
} };

PAGES.PERF = { name: 'PERFORMANCE', render(s) {
  const d = s.game.debug;
  if (!d) return none('NO PERFORMANCE DATA', 'In the game, set "Game Telemetry Debug Info" to Yes');
  const fLv = d.fps < 25 ? 'crit' : d.fps < 40 ? 'warn' : '', budget = d.frame || 1;
  const kb = (b) => (b == null ? '–' : b >= 1e6 ? (b / 1e6).toFixed(2) + ' Mbit/s' : Math.round(b / 1e3) + ' kbit/s');
  return `<div class="cols c3"><div class="box"><span class="lbl">Frames per second</span><div class="big ${fLv}">${n0(d.fps)}</div></div>
    <div class="box"><span class="lbl">Ping</span><div class="big ${d.net && d.net.ping > 150 ? 'warn' : ''}">${d.net ? n0(d.net.ping) : '–'}<small>ms</small></div></div>
    <div class="box"><span class="lbl">Server FPS</span><div class="big ${d.server && d.server.fps < 10 ? 'crit' : d.server && d.server.fps < 20 ? 'warn' : ''}">${d.server ? n0(d.server.fps) : '–'}</div></div></div>
  <div class="cols c2 grow" style="margin-top:.7em">
    <div class="box"><span class="lbl">Frame time ${n1(d.frame)} ms</span>${bar('Main thread', d.main / budget, n1(d.main) + ' ms')}${bar('Render', d.render / budget, n1(d.render) + ' ms')}${d.gpu == null ? '' : bar('GPU', d.gpu / budget, n1(d.gpu) + ' ms')}
      ${d.vram ? bar('Video mem', d.vram.used / d.vram.budget, n1(d.vram.used / 1024) + ' GB', d.vram.used / d.vram.budget > 0.95 ? 'crit' : d.vram.used / d.vram.budget > 0.85 ? 'warn' : '') + kv('Video memory budget', n1(d.vram.budget / 1024) + ' GB') : ''}</div>
    <div class="box"><span class="lbl">Network and server</span>${d.net ? kv('Packet loss', n1(d.net.loss) + ' %', d.net.loss >= 2 ? 'warn' : '') + kv('Download', kb(d.net.in)) + kv('Upload', kb(d.net.out)) : kv('Network', 'not connected')}
      ${d.server ? kv('Server frame', n1(d.server.min) + ' to ' + n1(d.server.max) + ' ms') + kv('Server hitches', n0(d.server.hitch)) : ''}
      ${kv('Shard', esc(d.shard || d.shardId || '–'))}${kv('Game mode', esc(s.game.mode || '–'))}${d.universe ? kv('Universe date', new Date(d.universe).toISOString().slice(0, 16).replace('T', ' ')) : ''}</div></div>`;
} };

PAGES.BOOK = { name: 'LOGBOOK', needsLive: false, render(s) {
  const B = store.book; if (!B) return none('LOADING', 'Reading the logbook');
  const flights = B.flights.slice().reverse();
  if (s && s.flight) flights.unshift({ ...s.flight, end: null });
  const ships = {};
  for (const f of flights) { const x = (ships[f.ship] = ships[f.ship] || { n: 0, sec: 0 }); x.n++; x.sec += ((f.end || Date.now()) - f.start) / 1000; }
  const totalSec = Object.values(ships).reduce((a, x) => a + x.sec, 0);
  const byShip = Object.entries(ships).sort((a, b) => b[1].sec - a[1].sec).slice(0, 6);
  if (!flights.length) return none('EMPTY LOGBOOK', 'Every flight you make is written here and kept between sessions');
  return `<div class="cols c4">${tile('Flights', flights.length)}${tile('Time in ships', hm(totalSec))}${tile('Jumps', flights.reduce((a, f) => a + f.jumps, 0))}${tile('Sessions', B.sessions.length)}</div>
  <div class="cols grow" style="grid-template-columns:minmax(0,1.5fr) minmax(0,.5fr);margin-top:.6em">
    <div class="scroll"><table><thead><tr><th>When</th><th>Ship</th><th>From → to</th><th class="n">Time</th><th class="n">Top</th><th class="n">G</th><th class="n">Jumps</th><th class="n">Hull</th></tr></thead><tbody>
    ${flights.slice(0, 80).map((f) => `<tr><td>${day(f.start)}</td><td>${esc(f.ship)}</td><td>${esc(f.from || '?')} → ${f.end ? esc(f.to || '?') : '<span class="ok">in flight</span>'}</td><td class="n">${dur(((f.end || Date.now()) - f.start) / 1000)}</td>
      <td class="n">${n0(f.topSpeed)}</td><td class="n">${n1(f.maxG)}</td><td class="n">${f.jumps}</td><td class="n ${low(f.hullMin)}">${f.hullMin == null ? '–' : pc(f.hullMin)}</td></tr>`).join('')}</tbody></table></div>
    <div class="scroll"><table><thead><tr><th>Ship</th><th class="n">Time</th></tr></thead><tbody>${byShip.map(([n, x]) => `<tr><td>${esc(n)}</td><td class="n">${hm(x.sec)}</td></tr>`).join('')}</tbody></table></div></div>`;
} };

const STATUS = { live: ['In the universe', 'ok'], menu: ['Game connected, not in the universe yet', 'info'], offline: ['Game not found', 'warn'], no_passphrase: ['No passphrase entered', 'warn'], bad_passphrase: ['Passphrase refused by the game', 'crit'] };
PAGES.SETUP = { name: 'SETUP', needsLive: false, fixed: true, render() {
  const c = store.config || {};
  return `<div class="scroll stack"><div><h3>Game connection</h3><p id="st" style="margin:.3em 0"></p>
    <form class="setup"><label><span class="lbl">Game address</span><input type="text" name="addr" value="${esc(c.addr || '')}" spellcheck="false"></label>
      <label><span class="lbl">Passphrase ${c.hasPassphrase ? '(saved, leave empty to keep)' : ''}</span><input type="password" name="passphrase" autocomplete="off" placeholder="${c.hasPassphrase ? '••••••••' : 'From the game: Options, Comms'}"></label>
      <div class="btns"><button class="btn" type="submit">Save and connect</button></div>
      <p class="note">The passphrase is shown in the game under Options, Comms, Game Telemetry. It is stored on this PC only and is never shown again here.</p></form></div>
    <div><h3>Pages</h3><p class="note" style="margin:.3em 0">With AUTO lit, the screen changes page by itself: on foot, flight, combat, ground vehicle or turret. Pick a page by hand and it stays there until you press AUTO again.</p>
      <p class="note">For performance numbers, set "Game Telemetry Debug Info" to Yes in the game.</p></div>
    <div><h3>Data</h3><div class="btns" style="margin-top:.3em"><button class="btn" data-act="resetSession">Start a new session</button><button class="btn danger" data-act="clearBook">Empty the logbook</button><button class="btn danger" data-act="quit">Stop the app</button></div>
      <p class="note" style="margin-top:.4em">Everything stays on this PC. Unofficial fan project, not affiliated with Cloud Imperium Games.</p></div></div>`;
}, after(el) { const s = store.snap, x = STATUS[s ? s.status : 'offline'] || ['Starting', 'dim']; const st = $('#st', el); if (st) st.innerHTML = `<span class="${x[1]}">●</span> ${x[0]}`; } };

// ── Data ──
const store = { snap: null, log: [], history: [], book: null, config: null, app: false };
const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).then((r) => r.json());
const loadBook = () => fetch('api/logbook').then((r) => r.json()).then((b) => { store.book = b; }).catch(() => {});
async function start() {
  try {
    const d = await (await fetch('api/start')).json();
    Object.assign(store, { config: d.config, snap: d.snap, log: d.log || [], history: d.history || [] });
  } catch { /* the socket will retry */ }
  loadBook(); setInterval(loadBook, 20000);
  connect();
  draw();
}
function connect() {
  const ws = new WebSocket(`ws://${location.host}/`);
  ws.onopen = () => { store.app = true; };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === 'snap') { store.snap = m.snap; draw(); }
    if (m.type === 'log') { store.log.push(...m.log); if (store.log.length > 600) store.log.splice(0, store.log.length - 600); if (m.log.some((e) => e.kind === 'ship')) setTimeout(loadBook, 500); }
    if (m.type === 'sample') { store.history.push(m.sample); if (store.history.length > 3600) store.history.shift(); }
    if (m.type === 'reset') { store.log = []; store.history = []; }
  };
  ws.onclose = () => { store.app = false; draw(); setTimeout(connect, 1500); };
}

// ── Activity pages ──
// The screen shows one page for what you are doing. Each page is a fixed arrangement of panels.
// AUTO follows the game; picking a page by hand keeps it there until AUTO is pressed again.
const ACTS = {
  // Walking, EVA, downed: your body, the place, the job. Nothing about ships.
  FOOT: { name: 'ON FOOT', grid: '"a b" "c d" / 1fr 1fr', tall: '"a a" 1fr "b c" 1fr "d d" 1fr / 1fr 1fr', panels: ['VIT', 'LOC', 'CON', 'LOG'] },
  // Flying from A to B: instruments, the ship's condition, the trip, the job. No weapons.
  FLIGHT: { name: 'FLIGHT', grid: '"a b b" "a c d" / 1.3fr 1fr 1fr', tall: '"a a" 1.5fr "b b" 1fr "c d" .8fr / 1fr 1fr', panels: ['FLT', 'SYS', 'ROUTE', 'CON'] },
  // Guns or missile mode: instruments, what is hitting you, weapons, faults. No trip, no job.
  COMBAT: { name: 'COMBAT', grid: '"a b c" "a d c" / 1.3fr 1fr 1fr', tall: '"a a" 1.5fr "b c" 1fr "d d" .9fr / 1fr 1fr', panels: ['FLT', 'DEF', 'WPN', 'STA'] },
  // Driving: speed and heading, the vehicle, the ground you are on, yourself, the job. No altitude, no quantum.
  GROUND: { name: 'GROUND', grid: '"a b c" "a d e" / 1.3fr 1fr 1fr', tall: '"a a" 1.5fr "b c" .65fr "d e" 1fr / 1fr 1fr', panels: ['DRV', 'SYS', 'LOC', 'VIT', 'CON'] },
  // Manning a turret: your weapons, what is hitting the ship, faults, yourself.
  TURRET: { name: 'TURRET', grid: '"a b" "c d" / 1fr 1fr', tall: '"a a" .9fr "b d" 1fr "c c" 1fr / 1fr 1fr', panels: ['WPN', 'DEF', 'STA', 'VIT'] },
  DATA: { name: 'RECORDS', grid: '"a b c" "d d e" / 1.2fr 1fr 1fr', tall: '"a a" 1.2fr "b c" 1fr "d d" .8fr "e e" 1fr / 1fr 1fr', panels: ['TRD', 'LOG', 'SES', 'BOOK', 'PERF'], manual: true },
  SETUP: { name: 'SETUP', grid: '"a" / 1fr', panels: ['SETUP'], manual: true },
};
/** Which activity page fits this moment. */
let lastFight = 0;
function activityOf(s) {
  if (!s || s.status !== 'live' || !s.ctx) return null;
  const c = s.ctx, wheels = s.veh && ['ground', 'gravlev', 'boat'].includes(s.veh.type);
  if (c === 'turret') return 'TURRET';
  if (c === 'combat') {
    // The game reports guns mode all the time in SCM, so that alone is not a fight. A fight is missile mode,
    // firing, being hit or a missile warning; the page then stays for 30 seconds after the last of those.
    const ann = (s.veh && s.veh.ann) || {}, hot = (st) => !!st && st !== 'nominal' && st !== 'off';
    if (s.actor.mode === 'missile' || hot(ann.hit) || hot(ann.misl) || (s.ff && s.ff.gunfire > 0.05)) lastFight = Date.now();
    return wheels ? 'GROUND' : Date.now() - lastFight < 30000 ? 'COMBAT' : 'FLIGHT';
  }
  if (c === 'pilot' || c === 'quantum' || c === 'mining' || c === 'salvage' || c === 'scanning') return wheels ? 'GROUND' : 'FLIGHT';
  return 'FOOT';   // on foot, EVA, downed, or riding in a seat that controls nothing
}

let view = { auto: true, act: 'FOOT', trd: {} };
try { const v = JSON.parse(localStorage.getItem('sc-mfd-view')); if (v && ACTS[v.act]) view = { auto: v.auto !== false, act: v.act, trd: v.trd || {} }; } catch { /* default */ }
const saveView = () => localStorage.setItem('sc-mfd-view', JSON.stringify(view));
// A screen turned on its side gets its own arrangement: the big instrument across the top, the rest in rows under it.
const isTall = () => window.innerHeight > window.innerWidth * 1.1;
let tallNow = isTall();
let panes = [], shown = null, seen = null, seenSince = 0, actNow = null;

function build() {
  const A = ACTS[view.act], grid = $('#grid');
  shown = view.act;
  tallNow = isTall();
  grid.style.gridTemplate = (tallNow && A.tall) || A.grid;
  document.body.classList.toggle('tall', tallNow);
  grid.innerHTML = '';
  panes = A.panels.map((page, k) => {
    const el = document.createElement('section');
    el.className = 'mfd';
    el.style.gridArea = 'abcdef'[k];
    el.innerHTML = `<div class="title"><b>${PAGES[page].name}</b></div><div class="screen"></div>`;
    const pane = { k, el, screen: $('.screen', el), page, last: null, state: page === 'TRD' ? { ...view.trd } : {} };
    el.addEventListener('click', (ev) => onClick(ev, pane));
    el.addEventListener('submit', (ev) => onSubmit(ev, pane));
    el.addEventListener('mousemove', (ev) => onHover(ev, pane));
    el.addEventListener('mouseleave', () => { if (pane.state.hoverT != null) { pane.state.hoverT = null; drawPane(pane); } });
    grid.appendChild(el);
    return pane;
  });
  drawTabs();
}
function drawTabs() {
  $('#tabs').innerHTML = `<button data-auto class="auto ${view.auto ? 'on' : ''}" title="Change page by itself with what you are doing">AUTO</button>`
    + Object.entries(ACTS).map(([id, a]) => `<button data-act="${id}" class="${id === view.act ? 'on' : ''} ${id === actNow ? 'now' : ''} ${a.manual ? 'manual' : ''}">${a.name}</button>`).join('');
}

function drawPane(pane) {
  const page = PAGES[pane.page], s = store.snap;
  let html;
  if (!store.app && page.needsLive !== false) html = none('APP NOT RUNNING', 'Start SC MFD Companion again, this page reconnects by itself');
  else html = (page.needsLive === false ? null : notLive(s)) || page.render(s, pane);
  const key = pane.page + '|' + (page.fixed ? (store.config ? 1 : 0) : html);
  if (key !== pane.last) {
    // Keep the scroll position of a list when its content changes.
    const sc = $('.scroll', pane.screen), top = sc ? sc.scrollTop : 0;
    pane.screen.innerHTML = html;
    pane.last = key;
    const sc2 = $('.scroll', pane.screen); if (sc2 && top) sc2.scrollTop = top;
  }
  if (page.after) page.after(pane.screen);
}

const CONN = { live: 'LIVE', menu: 'STANDBY', offline: 'NO GAME', no_passphrase: 'NO PASSPHRASE', bad_passphrase: 'BAD PASSPHRASE' };
// The strip across the top: link, page, then the five things that matter most right now.
function fma(s, status) {
  const cell = (v, l, c = '') => `<div class="${c}">${esc(v)}<small>${esc(l)}</small></div>`;
  let o = status === 'app' ? cell('APP OFF', 'COMPANION', 'crit') : cell(CONN[status] || status, 'GAME LINK', status === 'live' ? '' : 'warn');
  o += cell(ACTS[view.act].name, view.auto ? 'PAGE · AUTO' : 'PAGE · HELD', view.auto ? '' : 'w');
  const A = s && s.status === 'live' && s.actor;
  if (!A) return o + cell('–', '').repeat(5);
  const V = s.veh, L = A.loc, here = L.path[L.path.length - 1];
  if (V) {
    const q = V.qt, moving = V.gear === 'deploying' || V.gear === 'retracting';
    o += cell(V.mm ? up(V.mm.mode) + (V.mm.spooled ? '' : ' SPOOL') : up(V.type), 'MASTER MODE', V.mm && !V.mm.spooled ? 'warn' : '');
    o += cell(V.assists ? (V.assists.coupled === 'on' ? 'COUPLED' : 'DECOUPLED') : '–', 'IFCS', V.assists && V.assists.coupled !== 'on' ? 'w' : '');
    o += cell(V.landed ? 'LANDED' : V.gear ? 'GEAR ' + (moving ? 'MOVING' : V.gear === 'deployed' ? 'DOWN' : 'UP') : 'UNDERWAY', V.landed ? 'ON THE GROUND' : 'LANDING GEAR', moving ? 'warn' : 'w');
    o += q && q.dest ? cell(q.dest.toUpperCase(), 'QT DESTINATION', 'mag') : cell(q ? up(q.state) : 'NONE', 'QUANTUM DRIVE', 'w');
    o += cell(V.name.toUpperCase(), (V.maker || here || '').toUpperCase(), 'w span2');
  } else {
    o += cell((here || 'UNKNOWN').toUpperCase(), (L.path.slice(0, -1).join(' · ') || 'LOCATION').toUpperCase(), 'w span2');
    o += cell(L.armistice ? 'ARMISTICE' : 'OPEN', 'ZONE', L.armistice ? '' : 'w');
    o += cell((L.jurisdiction || 'NONE').toUpperCase(), 'JURISDICTION', 'w');
    o += cell('CRIMESTAT ' + A.crime, 'LAW', A.crime ? 'warn' : '');
    o += cell((A.name || 'PILOT').toUpperCase(), up(A.loco), 'w');
  }
  return o;
}
function draw() {
  const s = store.snap, status = !store.app ? 'app' : s ? s.status : 'offline';
  follow(s);
  $('#fma').innerHTML = fma(s, status);
  $('#cas').innerHTML = s && s.alerts.length ? s.alerts.slice(0, 9).map((a) => `<span class="${a.lv}">${esc(a.text)}</span>`).join('') : '<span class="none">NO CAUTIONS</span>';
  if (shown !== view.act) build();
  for (const p of panes) drawPane(p);
}

// A new activity has to hold for a moment before the page changes, so standing up from a seat
// for a second does not flip the screen.
function follow(s) {
  const a = activityOf(s), now = Date.now();
  if (a !== seen) { seen = a; seenSince = now; }
  if (a && a !== actNow && (actNow === null || now - seenSince >= 1500)) {
    actNow = a;
    if (view.auto) { view.act = a; saveView(); }
    drawTabs();
  }
}

function onClick(ev, pane) {
  const b = ev.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'mins' || act === 'set') { pane.state[act] = Number(b.dataset.v); view.trd = { mins: pane.state.mins, set: pane.state.set }; saveView(); return drawPane(pane); }
  if (act === 'resetSession' && confirm('Start a new session? Session totals, the event log and the trend lines start again. The logbook is kept.')) post('api/session/reset');
  if (act === 'clearBook' && confirm('Empty the logbook? Every saved flight and session is deleted. This cannot be undone.')) post('api/logbook/clear').then(loadBook);
  if (act === 'quit' && confirm('Stop SC MFD Companion?')) post('api/quit');
}
function onSubmit(ev, pane) {
  ev.preventDefault();
  const f = new FormData(ev.target);
  post('api/config', { addr: f.get('addr'), passphrase: f.get('passphrase') }).then((c) => { store.config = c; pane.last = null; drawPane(pane); });
}
function onHover(ev, pane) {
  const svg = ev.target.closest('.chart svg'); if (!svg) return;
  const r = svg.getBoundingClientRect(), t0 = Number(svg.dataset.t0), t1 = Number(svg.dataset.t1);
  pane.state.hoverT = t0 + clamp((ev.clientX - r.left) / r.width) * (t1 - t0);
  drawPane(pane);
}

$('#tabs').addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  if ('auto' in b.dataset) { view.auto = !view.auto; if (view.auto && actNow) view.act = actNow; }
  else { view.act = b.dataset.act; view.auto = false; }   // picking a page by hand keeps it there
  saveView(); drawTabs(); draw();
});
$('#full').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()));
setInterval(() => { document.body.classList.toggle('bk'); }, 450);
setInterval(() => { $('#clock').textContent = clock(Date.now()); for (const p of panes) if (PAGES[p.page].needsLive === false && p.state.hoverT == null) drawPane(p); }, 1000);
window.addEventListener('resize', () => { if (isTall() !== tallNow) build(); });
build();
start();
})();
