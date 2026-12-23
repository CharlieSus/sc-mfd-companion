// A made-up game for the browser demo. It is not part of the app you download: the demo page runs it in place of
// Star Citizen, and its buttons change what the pretend pilot is doing. It produces the same frames the game's
// telemetry service sends, so the demo shows exactly what the app would.
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const toward = (x, to, step) => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));
const loc = (id, display_name) => ({ id, display_name: display_name || id });
const DEPLOY = 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_';
const SPACE = 100000;   // above this the pretend ship is in open space, where the game sends no altitude

const PLACES = [
  { planet: 'ArcCorp', city: 'Area18', port: loc('Riker', 'Riker Memorial Spaceport'), law: loc('ArcCorp'), temp: 21.5, ground: 310, air: true },
  { planet: 'Crusader', city: 'Orison', port: loc('Orison_Spaceport', 'August Dunlow Spaceport'), law: loc('Crusader', 'Crusader Industries'), temp: -34, ground: 1280, air: true },
];

// What the telemetry client adds when it decodes a frame: a "_name" marker beside every field that is present.
function mark(o) {
  if (Array.isArray(o)) { o.forEach(mark); return o; }
  if (!o || typeof o !== 'object') return o;
  for (const k of Object.keys(o)) { if (o[k] === null || o[k] === undefined) { delete o[k]; continue; } mark(o[k]); o['_' + k] = k; }
  return o;
}

// The tour: what the demo does by itself until a button is pressed. [seconds to wait, action]
const TOUR = [[5, 'fly'], [9, 'space'], [8, 'quantum'], [24, 'fight'], [5, 'missile'], [9, 'fight'], [5, 'land'], [12, 'foot'], [6, 'rover'], [10, 'turret'], [4, 'fight'], [9, 'fight'], [3, 'foot'], [4, 'hurt'], [2, 'hurt'], [2, 'hurt'], [14, 'heal']];

function createGame() {
  const startMs = Date.now();
  const g = {
    seq: 0, time: 0, place: 0, seat: null,   // seat: null on foot, 'pilot', 'driver' or 'gunner'
    speed: 0, alt: PLACES[0].ground, hdg: 140, vs: 0, want: 'ground',   // want: 'ground', 'air' or 'space'
    hull: 1, faces: [1, 1, 1, 1], h2: 0.92, qf: 0.84, boost: 1, boosting: false, g: 1, gmax: 1,
    health: 100, down: 0, downT: 0,
    qt: 'OFF', qtT: 0, qtWant: false, nav: false, spoolT: 9,
    fight: false, nextHit: 0, hitT: 0, mislT: 0, sinceHit: 99, decoy: 24, noise: 12, face: 0,
    gear: 'DEPLOYED', gearT: 0, lights: true,
    uec: 251337, crime: 0, done: 0, contractT: 0,
    events: [], tour: true, tourAt: 0, tourT: 0,
  };
  const ev = (type) => g.events.push({ type: 'GAME_EVENT_TYPE_ACTOR_' + type });
  const here = () => PLACES[g.place];
  const inSpace = () => g.alt === null;
  const landed = () => !inSpace() && g.alt <= here().ground + 0.5;
  ev('SPAWN');

  function sit(seat) {
    if (g.down) return;
    if (g.seat === seat) return;
    if (g.seat) leave();
    g.seat = seat; ev('ENTER_SEAT');
    if (seat === 'driver') { g.speed = 0; g.hull = 1; }
  }
  function leave() {
    if (!g.seat) return;
    // Nobody steps out in mid-air: the ship is put down first.
    if (!landed()) { g.alt = here().ground; g.vs = 0; }
    g.speed = 0; g.want = 'ground'; g.fight = false; g.nav = false; g.qt = 'OFF'; g.qtWant = false; g.gear = 'DEPLOYED';
    g.seat = null; ev('LEAVE_SEAT');
    if (g.done === 1) { g.done = 2; g.contractT = 5; }
  }
  function hit() {
    if (!g.seat || g.down) return;
    g.hitT = 0.7; g.sinceHit = 0;
    if (g.seat === 'driver') { g.hull = clamp(g.hull - 0.06, 0.05, 1); return; }
    g.face = (g.face + 1 + Math.floor(Math.random() * 2)) % 4;
    if (g.nav || g.faces[g.face] <= 0.05) g.hull = clamp(g.hull - 0.045, 0.05, 1);
    else g.faces[g.face] = clamp(g.faces[g.face] - 0.3, 0.03, 1);
  }

  const actions = {
    foot() { leave(); },
    fly() { sit('pilot'); g.want = 'air'; g.qtWant = false; },
    space() { sit('pilot'); g.want = 'space'; },
    land() { if (g.seat !== 'pilot') return; g.want = 'ground'; g.qtWant = false; g.fight = false; if (inSpace()) g.alt = SPACE; },
    quantum() { sit('pilot'); if (g.qt === 'OFF' || g.qt === 'IDLE') { g.want = 'space'; g.qtWant = true; g.fight = false; } },
    fight() { if (g.seat !== 'pilot' && g.seat !== 'gunner') sit('pilot'); if (g.seat === 'pilot' && landed()) g.want = 'air'; g.fight = !g.fight; g.nextHit = 1; if (g.fight) { g.qtWant = false; } },
    hit,
    missile() { if (g.seat && g.seat !== 'driver' && !g.down) g.mislT = 4; },
    rover() { sit('driver'); },
    turret() { sit('gunner'); if (landed()) g.want = 'air'; },
    hurt() { if (g.down) return; g.health = Math.max(0, g.health - 35); if (g.health <= 0) { if (g.seat) leave(); g.down = 1; g.downT = 6; ev('DOWNED'); } },
    heal() { if (!g.down) g.health = 100; },
    gear() { if (g.seat === 'pilot' && !landed() && !g.gearT) { g.gearT = 2; g.gear = g.gear === 'DEPLOYED' ? 'RETRACTING' : 'DEPLOYING'; } },
    lights() { g.lights = !g.lights; },
    tour() { g.tour = !g.tour; g.tourAt = 0; g.tourT = 0; },
  };

  function step(dt) {
    g.time += dt;
    if (g.tour) {
      g.tourT += dt;
      if (g.tourT >= TOUR[g.tourAt][0]) { g.tourT = 0; actions[TOUR[g.tourAt][1]](); g.tourAt = (g.tourAt + 1) % TOUR.length; }
    }
    // Body
    if (g.down === 1) { g.downT -= dt; if (g.downT <= 0) { g.down = 2; g.downT = 3; ev('DEAD'); } }
    else if (g.down === 2) { g.downT -= dt; if (g.downT <= 0) { g.down = 0; g.health = 100; g.uec -= 1250; ev('RESPAWN'); } }
    if (g.contractT > 0) { g.contractT -= dt; if (g.contractT <= 0) { g.uec += g.done === 2 ? 18500 : 0; g.done = g.done === 2 ? 3 : 0; g.contractT = g.done === 3 ? 6 : 0; } }
    g.hitT = Math.max(0, g.hitT - dt); g.sinceHit += dt;
    if (g.mislT > 0) { const before = g.mislT; g.mislT = Math.max(0, g.mislT - dt); if (before > 2 && g.mislT <= 2) { g.decoy = Math.max(0, g.decoy - 2); g.noise = Math.max(0, g.noise - 1); } }
    if (g.fight && g.seat) { g.nextHit -= dt; if (g.nextHit <= 0) { hit(); g.nextHit = 1.1 + Math.random() * 1.2; } }
    if (g.sinceHit > 5) g.faces = g.faces.map((f) => clamp(f + 0.12 * dt));
    if (!g.seat) return;

    if (g.seat === 'driver') {
      g.speed = Math.max(0, 16 + 12 * Math.sin(g.time / 3));
      g.hdg = (g.hdg + 9 * Math.sin(g.time / 5) * dt + 360) % 360;
      g.g = 1 + 0.3 * Math.abs(Math.sin(g.time * 1.7));
      return;
    }
    // Ship: height
    const ground = here().ground;
    if (g.gearT) { g.gearT = Math.max(0, g.gearT - dt); if (!g.gearT) g.gear = g.gear === 'RETRACTING' ? 'RETRACTED' : 'DEPLOYED'; }
    if (!inSpace()) {
      const goal = g.want === 'ground' ? ground : g.want === 'air' ? ground + 2400 : SPACE + 1;
      const gap = goal - g.alt, rate = clamp(Math.abs(gap) * (g.want === 'space' || g.alt > 12000 ? 0.45 : 0.3), g.want === 'space' ? 1500 : 4, g.want === 'space' || g.alt > 12000 ? 9000 : 380);
      const before = g.alt;
      g.alt = toward(g.alt, goal, rate * dt);
      g.vs = (g.alt - before) / dt;
      if (g.alt >= SPACE) { g.alt = null; g.vs = 0; }
      else if (!g.gearT) {
        if (g.gear === 'DEPLOYED' && g.alt > ground + 60 && g.want !== 'ground') { g.gear = 'RETRACTING'; g.gearT = 2; }
        if (g.gear === 'RETRACTED' && g.want === 'ground' && g.alt < ground + 400) { g.gear = 'DEPLOYING'; g.gearT = 2; }
      }
    } else if (g.want !== 'space') { g.alt = SPACE - 1; }
    // Ship: quantum travel
    if (g.qtWant && inSpace() && (g.qt === 'OFF' || g.qt === 'IDLE')) { g.qtWant = false; g.nav = true; g.spoolT = 0; g.qt = 'ALIGNING'; g.qtT = 0; }
    g.spoolT += dt;
    if (g.qt === 'ALIGNING') { g.qtT += dt; if (g.qtT >= 6) { g.qt = 'TRAVELING'; g.qtT = 0; } }
    else if (g.qt === 'TRAVELING') {
      g.qtT += dt; g.qf = Math.max(0.08, g.qf - 0.012 * dt);
      if (g.qtT >= 10) { g.qt = 'COOLDOWN'; g.qtT = 0; g.place = 1 - g.place; if (g.done === 0) g.done = 1; }
    } else if (g.qt === 'COOLDOWN') { g.qtT += dt; if (g.qtT >= 4) { g.qt = 'IDLE'; g.nav = false; g.spoolT = 0; } }
    else g.qt = inSpace() ? 'IDLE' : 'OFF';
    // Ship: speed, heading, fuel
    const isLanded = landed();
    const cruise = isLanded ? 0 : g.qt === 'TRAVELING' ? 0 : g.qt === 'ALIGNING' ? 180 : g.fight ? 215 + 70 * Math.sin(g.time / 1.7) : inSpace() ? 260 : g.want === 'ground' ? clamp((g.alt - ground) / 6, 8, 220) : 210;
    g.speed = toward(g.speed, cruise, 90 * dt);
    g.boosting = !isLanded && ((g.fight && Math.sin(g.time / 2.3) > 0.4) || (g.want !== 'ground' && g.vs > 300 && g.alt < 20000));
    g.boost = clamp(g.boost + (g.boosting ? -0.16 : 0.1) * dt);
    if (!isLanded && g.qt !== 'TRAVELING') g.hdg = (g.hdg + (g.fight ? 40 * Math.sin(g.time / 2) : 4) * dt + 360) % 360;
    g.g = isLanded ? 1 : g.fight ? 2.4 + 2.6 * Math.abs(Math.sin(g.time * 1.3)) : Math.abs(g.vs) > 100 ? 1.7 : 1;
    g.gmax = Math.max(g.gmax, g.g);
    if (!isLanded) g.h2 = Math.max(0.05, g.h2 - (g.boosting ? 0.0016 : 0.0004) * dt);
    if (g.fight && g.hull < 0.5) g.crime = 1;
  }

  function frame() {
    const P = here(), t = g.time, space = inSpace(), isLanded = landed(), seated = !!g.seat;
    const ship = g.seat === 'pilot' || g.seat === 'gunner', onGround = !space && g.alt <= P.ground + 0.5;
    const atPort = onGround, dead = g.down === 2, downed = g.down === 1;
    const firing = g.fight && ship && Math.sin(t * 5) > 0.2;
    const place = [loc('Stanton'), ...(space && g.qt === 'TRAVELING' ? [] : [loc(P.planet)]), ...(space ? [] : [loc(P.city)]), ...(atPort ? [P.port] : [])];
    const f = {
      header: { sequence: ++g.seq, game_time_unix_ms: Date.now() },
      game: {
        state: 'GAME_STATE_IN_GAME', menu_open: false, game_mode: 'SC_Default',
        debug: {
          fps: 78 + 9 * Math.sin(t / 3) - (g.fight ? 14 : 0), frame_time_ms: 12.8 + (g.fight ? 2.6 : 0) + Math.sin(t / 3),
          main_thread_ms: 7.4 + Math.sin(t / 2), render_thread_ms: 5.1 + 0.6 * Math.cos(t / 2), gpu_ms: 9.6 + (g.fight ? 2 : 0),
          vram: { used_mb: 9800 + Math.round(400 * Math.sin(t / 20)), budget_mb: 15200 },
          network: { ping_ms: 48 + 6 * Math.sin(t), packet_loss_percent: 0, bits_per_second_in: 310000 + 60000 * Math.sin(t / 4), bits_per_second_out: 92000 },
          server: { fps: 27 + 3 * Math.sin(t / 6), min_frame_time_ms: 22, max_frame_time_ms: 61 + 20 * Math.abs(Math.sin(t / 9)), hitch_count: 3 },
          universe_time_unix_ms: 32503680000000 + (Date.now() - startMs) * 6, shard_id: 'demo-shard-010', shard_name: 'US-East Demo 010',
        },
      },
      events: { events: g.events.splice(0) },
      actor: {
        vitals: {
          health: { current: dead ? 0 : downed ? 4 : g.health, max: 100 },
          oxygen: { current: dead ? 0 : downed ? 0.42 : 0.98, max: 1 },
          hunger: { current: Math.max(20, 64 - t / 40), max: 100 }, thirst: { current: Math.max(15, 41 - t / 30), max: 100 },
          body_temperature: { current: g.health < 50 || downed ? 38.6 : 36.8 + 0.1 * Math.sin(t / 5), max: 45 },
          heart_rate: dead ? 0 : downed ? 36 : g.health < 50 ? 150 : g.fight && seated ? 118 + 10 * Math.sin(t) : seated ? 84 : 72 + 5 * Math.sin(t / 2),
          gravity: 1, pressure: P === PLACES[1] && !seated ? 1.4 : 1, intoxication_level: 0,
        },
        state: {
          locomotion: 'ACTOR_LOCOMOTION_STATE_' + (seated ? 'SEATED' : 'ON_FOOT'),
          crew_role: 'ACTOR_CREW_ROLE_' + (g.seat === 'gunner' ? 'GUNNER' : seated ? 'PILOT' : 'UNSPECIFIED'),
          seat_name: g.seat === 'gunner' ? 'Turret' : g.seat === 'driver' ? 'Driver' : seated ? 'Pilot' : '',
          uec_balance: g.uec,
          // As in the game: a pilot in SCM is in guns mode all the time.
          operator_mode: !seated ? null : 'ACTOR_OPERATOR_MODE_' + (g.seat === 'gunner' ? 'TURRET' : g.seat === 'driver' ? 'FLIGHT' : g.qt === 'ALIGNING' || g.qt === 'TRAVELING' ? 'QUANTUM_NAVIGATION' : g.nav ? 'FLIGHT' : 'COMBAT'),
          location: { hierarchy: place, jurisdiction: space ? loc('UEE') : P.law, armistice_zone: atPort },
          tracked_contract: g.done === 3 ? null : {
            revision: g.done + 1,
            details: {
              contract_id: 'demo_delivery', title: 'Priority Medical Delivery', giver_name: 'Covalex Shipping',
              current_objective: { text: g.done === 0 ? 'Quantum travel to the delivery point' : g.done === 1 ? 'Land and deliver 1/1 crate on foot' : 'Delivery complete' },
              objectives_completed: Math.min(g.done, 2), objectives_total: 2, ends_at_unix_ms: startMs + Math.ceil((t + 1) / 1800) * 1800e3,
            },
          },
          crime_stat: g.crime, player_name: 'DemoPilot',
        },
        environment: { external_temperature: space ? -180 : P.temp + 2 * Math.sin(t / 4), ambient_radiation_rate: 0, breathable_atmosphere: !space && P.air },
      },
      force_feedback: {
        angular: { x: { resistance: g.fight ? 0.4 : 0.1, damping: 0.2 }, y: { resistance: 0.1, damping: 0.2 }, z: { resistance: 0.1, damping: 0.2 } },
        linear: { x: { resistance: 0, damping: 0 }, y: { resistance: 0, damping: 0 }, z: { resistance: 0, damping: 0 } },
        gunfire: firing ? 0.8 : 0, stick_shaker: 0,
      },
    };
    const A = (lvl) => 'ANNUNCIATOR_STATE_' + ['NOMINAL', 'MINOR_ON', 'MINOR_FLASHING', 'MAJOR_ON', 'MAJOR_FLASHING', 'OFF'][lvl];
    const boost = { engaged: g.boosting, output: g.boosting ? 1 : 0, reserves: g.boost, critical: g.boost < 0.12 };

    if (g.seat === 'driver') {
      f.vehicle = { state: {
        name: 'Ursa Medivac', class_name: 'RSI_Ursa_Medivac', manufacturer: 'Roberts Space Industries', type: 'VEHICLE_TYPE_GROUND',
        lights_enabled: g.lights, doors: { open_state: 'DOOR_OPEN_STATE_CLOSED', lock_state: 'DOOR_LOCK_STATE_UNLOCKED' }, health: g.hull,
        power: { powerplants: true, engines: true, weapons: false, coolers: true, life_support: true, gravity_generators: false, sensors: true, shield_generators: false, shield_emitters: false },
        annunciators: { pwr: A(0), wpn: A(5), thr: A(0), shld: A(5), cool: A(0), qdrv: A(5), radr: A(0), prox: A(0), hit: A(g.hitT ? 4 : 0), misl: A(0) },
        flight: {
          state: { is_landed: false },
          instruments: { speed: g.speed, hydrogen_fuel: 0.71, g_meter: { current: g.g, max: 1.4 }, boost: { engaged: false, output: 0, reserves: 1, critical: false },
            altitude: P.ground, radar_altitude: 0, vertical_speed_indicator: 0, atmospheric_density: 1.2, heading: g.hdg },
        },
      } };
    } else if (ship) {
      const shield = g.faces.reduce((a, b) => a + b, 0) / 4, on = (active, enabled = true) => ({ enabled, active });
      const spooled = g.spoolT > 2.5, near = !space;
      f.vehicle = { state: {
        name: 'Cutlass Red', class_name: 'DRAK_Cutlass_Red', manufacturer: 'Drake Interplanetary', type: 'VEHICLE_TYPE_SPACESHIP',
        lights_enabled: g.lights, doors: { open_state: 'DOOR_OPEN_STATE_' + (isLanded ? 'OPENED' : 'CLOSED'), lock_state: 'DOOR_LOCK_STATE_' + (isLanded ? 'UNLOCKED' : 'LOCKED') },
        health: g.hull, shields: { level: g.nav ? 0 : shield, faces: g.nav ? [0, 0, 0, 0] : g.faces.slice() },
        master_mode: { mode: 'VEHICLE_MASTER_MODE_' + (g.nav ? 'NAVIGATION' : 'SCM'), spooled },
        power: { powerplants: true, engines: true, weapons: !g.nav, coolers: true, life_support: true, gravity_generators: true, sensors: true, shield_generators: true, shield_emitters: !g.nav },
        annunciators: {
          pwr: A(0), wpn: A(g.nav ? 5 : 0), thr: A(g.hull < 0.6 ? 1 : 0), shld: A(g.nav ? 5 : shield < 0.35 ? 4 : shield < 0.7 ? 1 : 0), cool: A(g.fight && g.boost < 0.3 ? 2 : 0),
          qdrv: A(g.qt === 'COOLDOWN' ? 1 : 0), radr: A(0), prox: A(near && !isLanded && g.alt < P.ground + 150 ? 1 : 0), hit: A(g.hitT ? 4 : 0), misl: A(g.mislT ? 4 : 0),
        },
        flight: {
          state: { is_landed: isLanded, gear: DEPLOY + g.gear, vtol: DEPLOY + (near && g.alt < P.ground + 300 ? 'DEPLOYED' : 'RETRACTED') },
          settings: {
            ifcs_coupled: on(!g.fight), ifcs_esp: on(g.fight), ifcs_gravity_compensation: on(near), ifcs_g_safe: on(!g.boosting), ifcs_cruise_mode: on(!g.fight && !isLanded && g.qt !== 'TRAVELING'),
            ifcs_spacebreak_enables_boost: true, ifcs_speed_limiter: on(g.want === 'ground' && !isLanded), ifcs_proximity_assist: on(false), ifcs_proximity_assist_landing: on(g.gear !== 'RETRACTED'),
            ifcs_stability: on(true), ifcs_core: on(true), advanced_hud_enabled_scm: true, advanced_hud_enabled_nav: false, advanced_hud_labels: true, course_prediction: false,
            ifcs_wind_compensation: on(near && g.alt < 20000), ifcs_g_safe_disabled_by_boost: true, ifcs_command_behaviour: on(false, false), flight_light_amplification: false,
          },
          instruments: {
            speed: g.speed, hydrogen_fuel: g.h2, quantum_fuel: g.qf, g_meter: { current: g.g, max: g.gmax }, boost,
            altitude: near ? g.alt : null, radar_altitude: near ? Math.max(0, g.alt - P.ground) : 0, vertical_speed_indicator: near ? g.vs : 0,
            atmospheric_density: near ? 1.2 * Math.exp(-g.alt / 9000) : 0, heading: g.hdg,
          },
        },
        quantum_travel: {
          state: 'QUANTUM_TRAVEL_STATE_' + g.qt, spool_ratio: g.qt === 'ALIGNING' ? clamp(g.qtT / 3) : g.qt === 'TRAVELING' ? 1 : 0, calibration_ratio: g.qt === 'ALIGNING' ? clamp((g.qtT - 3) / 3) : g.qt === 'TRAVELING' ? 1 : 0,
          destination: g.qt === 'ALIGNING' || g.qt === 'TRAVELING' ? loc(PLACES[1 - g.place].city) : null,
          eta_seconds: g.qt === 'TRAVELING' ? 10 - g.qtT : null, remaining_distance_m: g.qt === 'TRAVELING' ? (10 - g.qtT) * 5.3e9 : null,
        },
      } };
      const gun = (name, ready = true, inPreset = true) => ({ name, is_powered: !g.nav, ready_to_fire: !g.nav && ready, contained_in_preset: inPreset });
      f.weapons = {
        settings: { fallback_convergence_distance: true, magnified_ui: false, precision_lines: true, staggered_fire: false, use_lag_pips: true, use_single_pips: false, use_fading_pips: true, gimbals_locked: false },
        preset_index: 0, preset_name: g.seat === 'gunner' ? 'Turret guns' : 'Guns only',
        weapons: g.seat === 'gunner' ? [gun('CF-337 Panther Repeater'), gun('CF-337 Panther Repeater', !(g.fight && Math.floor(t) % 5 === 0))]
          : [gun('CF-227 Badger Repeater'), gun('CF-227 Badger Repeater'), gun('Mantis GT-220 Gatling', !(g.fight && Math.floor(t) % 4 === 0)), gun('MSD-322 Missile Rack', true, false)],
        countermeasures: [{ type: 'COUNTERMEASURE_TYPE_DECOY', amount: g.decoy }, { type: 'COUNTERMEASURE_TYPE_NOISE', amount: g.noise }],
      };
      if (g.seat === 'gunner') f.turret = { light_amplification: false };
    }
    return mark(f);
  }

  return {
    /** Move the pretend game on by dt seconds and return the next telemetry frame. */
    tick(dt) { step(dt); return frame(); },
    /** Press one of the demo buttons. Any press but the tour button itself ends the tour. */
    press(name) { if (!actions[name]) return; if (name !== 'tour') g.tour = false; actions[name](); },
    /** What the buttons should show as lit. */
    lit() { return { tour: g.tour, foot: !g.seat, fly: g.seat === 'pilot' && !inSpace(), space: g.seat === 'pilot' && inSpace() && g.qt !== 'ALIGNING' && g.qt !== 'TRAVELING', quantum: g.qt === 'ALIGNING' || g.qt === 'TRAVELING' || g.qtWant, fight: g.fight, rover: g.seat === 'driver', turret: g.seat === 'gunner', lights: g.lights }; },
  };
}

module.exports = { createGame };
