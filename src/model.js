// Turns raw telemetry frames into what the displays show: a tidy snapshot, session totals,
// an event log, one-per-second history for the trend graphs, and a logbook of flights.
const fs = require('fs');

const has = (o, n) => !!o && o['_' + n] === n;   // proto3 optional presence
const short = (e, prefix) => { const s = String(e || '').replace(prefix, ''); return !s || s === 'UNSPECIFIED' ? null : s.toLowerCase(); };
const gauge = (g) => (g ? { cur: g.current, max: g.max, r: g.max > 0 ? g.current / g.max : g.current } : null);
const avail = (a) => (a && a.active ? 'on' : a && a.enabled ? 'en' : '');
const nameOf = (l) => (l ? l.display_name || l.id : null);
const fmt = (n) => Math.round(n).toLocaleString('en-US');

const ASSISTS = ['ifcs_coupled', 'ifcs_cruise_mode', 'ifcs_speed_limiter', 'ifcs_g_safe', 'ifcs_esp', 'ifcs_stability', 'ifcs_gravity_compensation',
  'ifcs_wind_compensation', 'ifcs_proximity_assist', 'ifcs_proximity_assist_landing', 'ifcs_command_behaviour', 'ifcs_core'];
const FLAGS = ['ifcs_spacebreak_enables_boost', 'ifcs_g_safe_disabled_by_boost', 'advanced_hud_enabled_scm', 'advanced_hud_enabled_nav', 'advanced_hud_labels', 'course_prediction', 'flight_light_amplification'];

function distance(m) {
  const a = Math.abs(m);
  if (a < 1e3) return Math.round(m) + ' m';
  if (a < 1e6) return (m / 1e3).toFixed(1) + ' km';
  if (a < 1e9) return (m / 1e6).toFixed(2) + ' Mm';
  return (m / 1e9).toFixed(2) + ' Gm';
}

function newSession(now) {
  return { startedAt: now, deaths: 0, downs: 0, contracts: 0, uecEarned: 0, uecSpent: 0, topSpeed: 0, maxG: 0, jumps: 0, qtDistance: 0, flown: 0,
    hits: 0, missiles: 0, flights: 0, time: { foot: 0, eva: 0, pilot: 0, crew: 0, quantum: 0 }, ships: {} };
}

class Recorder {
  /** `file` is where the logbook is kept; null keeps nothing on disk. */
  constructor(file) {
    this.file = file;
    this.book = { flights: [], sessions: [] };
    if (file) { try { this.book = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ } }
    this.reset();
  }

  reset() {
    const now = Date.now();
    this.session = newSession(now);
    this.log = [];
    this.history = [];
    this.flight = null;
    this.p = {};            // previous values, for spotting changes
    this.contract = null;
    this.lastSeq = null;
    this.lastAt = null;
    this.lastSample = 0;
    this.down = false;
    this.snap = null;
  }

  note(kind, text, at = Date.now()) {
    const e = { t: at, kind, text };
    this.log.push(e);
    if (this.log.length > 600) this.log.shift();
    this.fresh.push(e);
  }

  /** Call with every frame. Returns { snap, log: new log entries, sample: new history point or null }. */
  update(frame, status) {
    const now = Date.now();
    this.fresh = [];
    const live = !!frame && status === 'connected';
    const snap = { t: now, status: live ? 'menu' : status, game: null, actor: null, veh: null, wpn: null, ff: null, turret: null, alerts: [], derived: {}, ctx: null, session: this.session, flight: this.flight };
    if (!live) { this.lastAt = null; this.snap = snap; return { snap, log: this.fresh, sample: null }; }

    const isNew = !frame.header || frame.header.sequence !== this.lastSeq;
    if (frame.header) this.lastSeq = frame.header.sequence;
    const dt = isNew && this.lastAt ? Math.min(1, (now - this.lastAt) / 1000) : 0;
    if (isNew) this.lastAt = now;
    const S = this.session, p = this.p;

    // ── Game and performance ──
    const g = frame.game || {};
    const d = has(g, 'debug') || g.debug ? g.debug : null;
    snap.game = {
      state: short(g.state, 'GAME_STATE_'), menu: !!g.menu_open, mode: g.game_mode || '', gameTime: frame.header ? frame.header.game_time_unix_ms : null,
      debug: d && d.fps ? {
        fps: d.fps, frame: d.frame_time_ms, main: d.main_thread_ms, render: d.render_thread_ms, gpu: has(d, 'gpu_ms') ? d.gpu_ms : null,
        vram: d.vram ? { used: d.vram.used_mb, budget: d.vram.budget_mb } : null,
        net: d.network ? { ping: d.network.ping_ms, loss: d.network.packet_loss_percent, in: d.network.bits_per_second_in, out: d.network.bits_per_second_out } : null,
        server: d.server ? { fps: d.server.fps, min: d.server.min_frame_time_ms, max: d.server.max_frame_time_ms, hitch: d.server.hitch_count } : null,
        universe: d.universe_time_unix_ms || null, shardId: has(d, 'shard_id') ? d.shard_id : null, shard: has(d, 'shard_name') ? d.shard_name : null,
      } : null,
    };

    if (isNew) {
      for (const ev of (frame.events && frame.events.events) || []) {
        const kind = short(ev.type, 'GAME_EVENT_TYPE_ACTOR_');
        if (kind === 'dead') { S.deaths++; this.down = true; this.note('death', 'You died'); }
        if (kind === 'downed') { S.downs++; this.down = true; this.note('death', 'Downed'); }
        if (kind === 'respawn') { this.down = false; this.note('life', 'Respawned'); }
        if (kind === 'spawn') { this.down = false; this.note('life', 'Spawned into the world'); }
        if (kind === 'enter_seat' && this.down) { this.down = false; this.note('life', 'Back on your feet'); }
      }
    }

    const actor = frame.actor;
    if (snap.game.state !== 'in_game' || !actor) { this.snap = snap; return { snap, log: this.fresh, sample: null }; }
    snap.status = 'live';

    // ── Player ──
    const v = actor.vitals || {}, st = actor.state || {}, env = actor.environment || {};
    const locHas = has(st, 'location') || st.location;
    const path = locHas ? (st.location.hierarchy || []).map(nameOf) : [];
    const tracked = has(st, 'tracked_contract') || st.tracked_contract ? st.tracked_contract : null;
    if (tracked && tracked.details && tracked.details.title) this.contract = tracked.details;
    const c = tracked ? this.contract : null;
    // Being revived sends no event: health climbing back from its lowest point is the sign.
    const hp = v.health ? v.health.current : null;
    if (this.down && hp != null) {
      this.downMin = this.downMin == null ? hp : Math.min(this.downMin, hp);
      if (hp > this.downMin + 1) { this.down = false; this.note('life', 'Revived'); }
    }
    if (!this.down) this.downMin = null;
    snap.actor = {
      name: st.player_name || '', down: this.down,
      health: gauge(v.health), oxygen: gauge(v.oxygen), hunger: gauge(v.hunger), thirst: gauge(v.thirst),
      temp: v.body_temperature ? v.body_temperature.current : null, hr: v.heart_rate, gravity: v.gravity, pressure: v.pressure, intox: v.intoxication_level || 0,
      env: { temp: env.external_temperature, rad: env.ambient_radiation_rate, breathable: !!env.breathable_atmosphere },
      loco: short(st.locomotion, 'ACTOR_LOCOMOTION_STATE_'), role: short(st.crew_role, 'ACTOR_CREW_ROLE_'), seat: st.seat_name || '',
      mode: has(st, 'operator_mode') ? short(st.operator_mode, 'ACTOR_OPERATOR_MODE_') : null,
      uec: st.uec_balance, crime: st.crime_stat || 0,
      loc: { path, jurisdiction: locHas && st.location.jurisdiction ? nameOf(st.location.jurisdiction) : null, armistice: !!(locHas && st.location.armistice_zone) },
      contract: c ? {
        id: c.contract_id, title: c.title, giver: c.giver_name, objective: c.current_objective ? c.current_objective.text : null,
        done: c.objectives_completed, total: c.objectives_total, endsAt: has(c, 'ends_at_unix_ms') ? c.ends_at_unix_ms : null,
      } : null,
    };
    const A = snap.actor;

    // ── Vehicle ──
    const vs = frame.vehicle && frame.vehicle.state ? frame.vehicle.state : null;
    if (vs && (vs.name || vs.class_name)) {
      const fl = vs.flight || null, ins = fl && fl.instruments, fst = fl && fl.state, set = fl && fl.settings, qt = vs.quantum_travel || null;
      const ann = {};
      if (vs.annunciators) for (const [k, val] of Object.entries(vs.annunciators)) if (!k.startsWith('_')) ann[k] = short(val, 'ANNUNCIATOR_STATE_') || 'nominal';
      // The game lights its thruster lamp on and off through a quantum jump, with nothing wrong.
      if (ann.thr && qt && short(qt.state, 'QUANTUM_TRAVEL_STATE_') === 'traveling') ann.thr = 'nominal';
      // The game keeps a minor weapons warning lit on a healthy ship with every gun ready, so only a major one counts.
      if (ann.wpn && ann.wpn.startsWith('minor')) ann.wpn = 'nominal';
      snap.veh = {
        name: vs.name || vs.class_name, cls: vs.class_name, maker: vs.manufacturer || '', type: short(vs.type, 'VEHICLE_TYPE_') || 'vehicle', lights: !!vs.lights_enabled,
        doors: vs.doors ? { open: short(vs.doors.open_state, 'DOOR_OPEN_STATE_'), lock: short(vs.doors.lock_state, 'DOOR_LOCK_STATE_') } : null,
        ann: vs.annunciators ? ann : null,
        power: vs.power ? Object.fromEntries(Object.entries(vs.power).filter(([k]) => !k.startsWith('_'))) : null,
        shields: vs.shields ? { level: vs.shields.level, faces: vs.shields.faces || [] } : null,
        hull: has(vs, 'health') ? vs.health : null,
        mm: vs.master_mode ? { mode: short(vs.master_mode.mode, 'VEHICLE_MASTER_MODE_'), spooled: !!vs.master_mode.spooled } : null,
        qt: qt ? {
          state: short(qt.state, 'QUANTUM_TRAVEL_STATE_'), spool: qt.spool_ratio, cal: qt.calibration_ratio, dest: qt.destination ? nameOf(qt.destination) : null,
          eta: has(qt, 'eta_seconds') ? qt.eta_seconds : null, dist: has(qt, 'remaining_distance_m') ? qt.remaining_distance_m : null,
        } : null,
        landed: fst ? !!fst.is_landed : null,
        gear: fst && has(fst, 'gear') ? short(fst.gear, 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_') : null,
        vtol: fst && has(fst, 'vtol') ? short(fst.vtol, 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_') : null,
        transform: fst && has(fst, 'transformation') ? short(fst.transformation, 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_') : null,
        assists: set ? Object.fromEntries(ASSISTS.map((k) => [k.replace('ifcs_', ''), avail(set[k])])) : null,
        flags: set ? Object.fromEntries(FLAGS.map((k) => [k.replace('ifcs_', ''), !!set[k]])) : null,
        ins: ins ? {
          speed: ins.speed, h2: ins.hydrogen_fuel, qf: has(ins, 'quantum_fuel') ? ins.quantum_fuel : null,
          g: ins.g_meter ? ins.g_meter.current : null, gmax: ins.g_meter ? ins.g_meter.max : null,
          boost: ins.boost ? { engaged: !!ins.boost.engaged, output: ins.boost.output, reserves: ins.boost.reserves, critical: !!ins.boost.critical } : null,
          alt: has(ins, 'altitude') ? ins.altitude : null, ralt: has(ins, 'altitude') ? ins.radar_altitude : null, vs: has(ins, 'altitude') ? ins.vertical_speed_indicator : null,
          dens: ins.atmospheric_density, hdg: ins.heading,
        } : null,
      };
    }
    const V = snap.veh;

    const wf = frame.weapons;
    if (wf && V) {
      const cm = (type) => { const pods = (wf.countermeasures || []).filter((x) => x.type === 'COUNTERMEASURE_TYPE_' + type); return pods.length ? pods.reduce((n, x) => n + x.amount, 0) : null; };
      snap.wpn = {
        preset: wf.preset_name || '', presetIndex: wf.preset_index,
        list: (wf.weapons || []).map((w) => ({ n: w.name, p: !!w.is_powered, r: !!w.ready_to_fire, in: !!w.contained_in_preset })),
        decoy: cm('DECOY'), noise: cm('NOISE'),
        settings: wf.settings ? Object.fromEntries(Object.entries(wf.settings).filter(([k]) => !k.startsWith('_'))) : null,
      };
    }
    const ff = frame.force_feedback;
    if (ff) snap.ff = { gunfire: ff.gunfire || 0, shaker: ff.stick_shaker || 0 };
    if (frame.turret) snap.turret = { lightAmp: !!frame.turret.light_amplification };

    // ── What changed since the last frame ──
    const qtState = V && V.qt ? V.qt.state : null;
    const inQt = qtState === 'traveling';
    // What you are doing right now: the displays can switch pages on this.
    const work = { mining: 'mining', salvage: 'salvage', scanning: 'scanning' }[A.mode];
    snap.ctx = this.down ? 'down' : qtState === 'aligning' || inQt ? 'quantum' : A.loco === 'eva' ? 'eva' : A.loco !== 'seated' ? 'foot'
      : work || (A.role === 'gunner' || A.mode === 'turret' ? 'turret' : A.mode === 'combat' || A.mode === 'missile' ? 'combat' : A.role === 'pilot' ? 'pilot' : 'crew');
    if (isNew) {
      const ctx = inQt ? 'quantum' : A.loco === 'eva' ? 'eva' : A.loco === 'seated' ? (A.role === 'pilot' ? 'pilot' : 'crew') : 'foot';
      S.time[ctx] += dt;

      if (typeof A.uec === 'number') {
        if (p.uec != null && A.uec !== p.uec) {
          const diff = A.uec - p.uec;
          if (diff > 0) S.uecEarned += diff; else S.uecSpent -= diff;
          this.note('money', (diff > 0 ? '+' : '−') + fmt(Math.abs(diff)) + ' aUEC');
        }
        p.uec = A.uec;
      }
      const where = path.join(' › ');
      if (where && where !== p.where) { if (p.where != null) this.note('nav', 'Now at ' + path[path.length - 1] + (path.length > 1 ? ' (' + path.slice(0, -1).join(', ') + ')' : '')); p.where = where; }
      if (A.loc.armistice !== p.armistice) { if (p.armistice != null) this.note('nav', A.loc.armistice ? 'Entered an armistice zone' : 'Left the armistice zone'); p.armistice = A.loc.armistice; }
      if (A.loc.jurisdiction !== p.juris) { if (p.juris !== undefined && A.loc.jurisdiction) this.note('nav', 'Jurisdiction: ' + A.loc.jurisdiction); p.juris = A.loc.jurisdiction; }
      if (A.crime !== p.crime) { if (p.crime != null) this.note('law', A.crime > p.crime ? 'CrimeStat rose to ' + A.crime : A.crime ? 'CrimeStat fell to ' + A.crime : 'CrimeStat cleared'); p.crime = A.crime; }

      // Contract: accepted, objective changed, finished or dropped.
      const cid = A.contract ? A.contract.id + '|' + A.contract.title : null;
      if (cid !== p.cid) {
        if (p.contract && !A.contract) {
          const pc = p.contract;
          if (pc.total > 0 && pc.done >= pc.total) { S.contracts++; this.note('contract', 'Contract complete: ' + pc.title); } else this.note('contract', 'Contract no longer tracked: ' + pc.title);
          this.contract = null;
        }
        if (A.contract) this.note('contract', 'Tracking contract: ' + A.contract.title + (A.contract.giver ? ' (' + A.contract.giver + ')' : ''));
        p.cid = cid; p.objective = A.contract ? A.contract.objective : null;
      } else if (A.contract && A.contract.objective !== p.objective) {
        if (A.contract.objective) this.note('contract', 'Objective: ' + A.contract.objective);
        p.objective = A.contract.objective;
      }
      p.contract = A.contract;

      // Vehicle: boarding and leaving make a logbook flight.
      const vkey = V ? V.cls : null;
      if (vkey !== p.vkey) {
        if (this.flight) this.endFlight(now, p.lastPlace);
        if (V) {
          S.flights++;
          this.flight = { ship: V.name, maker: V.maker, type: V.type, start: now, from: path[path.length - 1] || '', topSpeed: 0, maxG: 0, jumps: 0, qtDistance: 0, flown: 0, hits: 0, hullMin: V.hull == null ? null : V.hull, role: A.role || 'crew' };
          this.note('ship', 'Took the ' + (A.role === 'pilot' ? 'controls' : 'seat "' + (A.seat || 'crew') + '"') + ' of ' + V.name);
        } else if (p.vkey !== undefined) this.note('ship', 'Left the vehicle');
        p.vkey = vkey; p.qt = null; p.mm = null; p.landed = null; p.hullStep = 4; p.hit = false; p.misl = false;
      }
      p.lastPlace = path[path.length - 1] || p.lastPlace || '';

      if (V) {
        const F = this.flight, ins = V.ins;
        S.ships[V.name] = (S.ships[V.name] || 0) + dt;
        if (ins && !inQt && qtState !== 'cooldown') {
          if (ins.speed <= 3000) { S.topSpeed = Math.max(S.topSpeed, ins.speed); F.topSpeed = Math.max(F.topSpeed, ins.speed); }
          S.flown += ins.speed * dt; F.flown += ins.speed * dt;
        }
        if (ins && ins.g != null) { S.maxG = Math.max(S.maxG, ins.g); F.maxG = Math.max(F.maxG, ins.g); }
        if (V.hull != null) F.hullMin = F.hullMin == null ? V.hull : Math.min(F.hullMin, V.hull);

        if (qtState !== p.qt) {
          if (qtState === 'aligning') this.note('quantum', 'Aligning for quantum travel' + (V.qt.dest ? ' to ' + V.qt.dest : ''));
          if (qtState === 'traveling') {
            S.jumps++; F.jumps++;
            p.qtDist = V.qt.dist || 0;
            S.qtDistance += p.qtDist; F.qtDistance += p.qtDist;
            this.note('quantum', 'Quantum jump' + (V.qt.dest ? ' to ' + V.qt.dest : '') + (p.qtDist ? ', ' + distance(p.qtDist) : ''));
          }
          if (p.qt === 'traveling') this.note('quantum', 'Dropped out of quantum travel');
          p.qt = qtState;
        }
        const mm = V.mm ? V.mm.mode : null;
        if (mm !== p.mm) { if (p.mm && mm) this.note('ship', 'Master mode: ' + mm.toUpperCase()); p.mm = mm; }
        if (V.landed !== p.landed) { if (p.landed != null && V.landed != null) this.note('ship', V.landed ? 'Landed' : 'Took off'); p.landed = V.landed; }
        if (V.ann) {
          const bad = (s) => !!s && s !== 'nominal' && s !== 'off';
          const hit = bad(V.ann.hit), misl = bad(V.ann.misl);
          if (hit && !p.hit) { S.hits++; F.hits++; if (now - (p.hitNoted || 0) > 15000) { this.note('combat', 'Taking fire'); p.hitNoted = now; } }
          if (misl && !p.misl) { S.missiles++; this.note('combat', 'Missile warning'); }
          p.hit = hit; p.misl = misl;
        }
        if (V.hull != null) {
          const step = Math.ceil(V.hull * 4);   // 4 = above 75 %, 3 = 75 % or less, 2 = 50 % or less, ...
          if (step < p.hullStep && step < 4) this.note('combat', 'Hull below ' + step * 25 + '%');
          p.hullStep = step;
        }
      }
    }

    // ── Derived numbers ──
    const D = snap.derived;
    const hours = (now - S.startedAt) / 3600e3;
    D.uecNet = S.uecEarned - S.uecSpent;
    D.uecPerHour = hours > 1 / 60 ? D.uecNet / hours : null;
    if (A.contract && A.contract.endsAt) D.contractLeft = (A.contract.endsAt - now) / 1000;
    if (V && V.ins) {
      const ins = V.ins;
      if (ins.ralt != null && ins.vs != null && ins.vs < -3 && ins.ralt > 0) D.impactIn = ins.ralt / -ins.vs;
      // Fuel use: compare with the reading a minute ago in this same vehicle.
      const old = this.history.find((h) => h.t >= now - 60000 && h.ship === V.cls && h.h2 != null);
      if (old && now - old.t > 20000) {
        const perMin = (old.h2 - ins.h2) / ((now - old.t) / 60000);
        D.h2PerMin = perMin;
        if (perMin > 0.0005) D.h2Minutes = ins.h2 / perMin;
      }
    }
    snap.alerts = this.alerts(snap);
    snap.flight = this.flight;

    // ── One history point a second ──
    let sample = null;
    if (now - this.lastSample >= 1000) {
      this.lastSample = now;
      const ins = V && V.ins, dbg = snap.game.debug;
      sample = {
        t: now, ship: V ? V.cls : null,
        speed: ins && !inQt ? ins.speed : null, alt: ins ? ins.alt : null, g: ins ? ins.g : null, h2: ins ? ins.h2 : null, qf: ins ? ins.qf : null,
        hull: V ? V.hull : null, shield: V && V.shields ? V.shields.level : null,
        health: A.health ? A.health.r : null, hr: A.hr, temp: A.temp, uec: D.uecNet,
        fps: dbg ? dbg.fps : null, sfps: dbg && dbg.server ? dbg.server.fps : null, ping: dbg && dbg.net ? dbg.net.ping : null,
      };
      this.history.push(sample);
      if (this.history.length > 3600) this.history.shift();
    }
    this.snap = snap;
    return { snap, log: this.fresh, sample };
  }

  /** Cautions and warnings, most serious first. */
  alerts(s) {
    const out = [], A = s.actor, V = s.veh, D = s.derived;
    const add = (lv, text) => out.push({ lv, text });
    if (A.down) add('crit', 'INCAPACITATED');
    if (A.health && !A.down) { if (A.health.r <= 0.25) add('crit', 'HEALTH CRITICAL'); else if (A.health.r <= 0.5) add('warn', 'HEALTH LOW'); }
    if (A.oxygen && A.oxygen.r <= 0.5 && !A.down) add(A.oxygen.r <= 0.25 ? 'crit' : 'warn', 'BLOOD OXYGEN LOW');
    if (A.temp != null && (A.temp >= 39 || A.temp <= 35)) add('crit', A.temp >= 39 ? 'HYPERTHERMIA' : 'HYPOTHERMIA');
    else if (A.temp != null && (A.temp >= 38 || A.temp <= 35.5)) add('warn', A.temp >= 38 ? 'BODY TEMP HIGH' : 'BODY TEMP LOW');
    if (A.intox >= 3) add('crit', 'OVERDOSE'); else if (A.intox >= 1) add('warn', 'INTOXICATED');
    if (A.hunger && A.hunger.r <= 0.25) add(A.hunger.r <= 0.1 ? 'crit' : 'warn', 'HUNGRY');
    if (A.thirst && A.thirst.r <= 0.25) add(A.thirst.r <= 0.1 ? 'crit' : 'warn', 'THIRSTY');
    if (A.env.rad > 0) add('warn', 'RADIATION');
    if (!A.env.breathable && A.loco !== 'seated') add('info', 'AIR NOT BREATHABLE');
    if (A.crime > 0) add('warn', 'CRIMESTAT ' + A.crime);
    if (V) {
      const nav = V.mm && V.mm.mode === 'navigation', ins = V.ins, ann = V.ann || {};
      const bad = (x) => !!x && x !== 'nominal' && x !== 'off';
      if (bad(ann.misl)) add('crit', 'MISSILE');
      if (V.hull != null && V.hull <= 0.5) add(V.hull <= 0.25 ? 'crit' : 'warn', 'HULL ' + Math.round(V.hull * 100) + '%');
      if (V.shields && !nav && V.shields.level <= 0.5) add(V.shields.level <= 0.25 ? 'crit' : 'warn', 'SHIELDS LOW');
      if (bad(ann.hit)) add('warn', 'TAKING FIRE');
      if (D.impactIn != null && D.impactIn < 15 && V.landed === false) add('crit', 'TERRAIN ' + Math.ceil(D.impactIn) + ' s');
      if (ins && V.type !== 'ground' && ins.h2 <= 0.25) add(ins.h2 <= 0.1 ? 'crit' : 'warn', 'HYDROGEN LOW');
      if (ins && ins.qf != null && ins.qf <= 0.25) add(ins.qf <= 0.1 ? 'crit' : 'warn', 'QUANTUM FUEL LOW');
      if (ins && ins.boost && ins.boost.critical) add('warn', 'BOOST DEPLETED');
      if (s.ff && s.ff.shaker > 0.3) add('warn', 'STALL');
      if (ins && V.gear === 'deployed' && V.landed === false && ins.speed > 150) add('info', 'GEAR DOWN');
      for (const [k, label] of [['pwr', 'POWER'], ['thr', 'THRUSTERS'], ['cool', 'COOLING'], ['qdrv', 'QUANTUM DRIVE'], ['radr', 'RADAR'], ['wpn', 'WEAPONS'], ['prox', 'PROXIMITY']]) {
        if (bad(ann[k])) add(ann[k].startsWith('major') ? 'crit' : 'warn', label + (k === 'prox' ? '' : ' FAULT'));
      }
      if (V.mm && !V.mm.spooled) add('info', 'MODE SPOOLING');
    }
    const dbg = s.game.debug;
    if (dbg && dbg.net && dbg.net.loss >= 2) add('warn', 'PACKET LOSS ' + dbg.net.loss.toFixed(1) + '%');
    if (dbg && dbg.server && dbg.server.fps < 10) add('warn', 'SERVER SLOW');
    const rank = { crit: 0, warn: 1, info: 2 };
    return out.sort((a, b) => rank[a.lv] - rank[b.lv]);
  }

  endFlight(now, place) {
    const f = this.flight;
    this.flight = null;
    if (!f || now - f.start < 15000) return;   // sitting down for a moment is not a flight
    this.book.flights.push({ ...f, end: now, to: place || '' });
    if (this.book.flights.length > 1000) this.book.flights.shift();
    this.save();
  }

  /** Writes the logbook, with this session's totals kept up to date. */
  save() {
    const S = this.session;
    const active = Object.values(S.time).reduce((a, b) => a + b, 0);
    if (active > 30) {
      const row = { ...S, endedAt: Date.now() };
      const i = this.book.sessions.findIndex((x) => x.startedAt === S.startedAt);
      if (i >= 0) this.book.sessions[i] = row; else this.book.sessions.push(row);
      if (this.book.sessions.length > 400) this.book.sessions.shift();
    }
    if (!this.file) return;
    try { fs.writeFileSync(this.file, JSON.stringify(this.book)); } catch { /* not fatal */ }
  }

  clearBook() { this.book = { flights: [], sessions: [] }; this.save(); }
}

module.exports = { Recorder };
