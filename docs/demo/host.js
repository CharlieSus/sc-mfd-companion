// The browser demo's stand-in for the app on your PC. The real page asks a local server for data;
// here the same questions are answered in the page itself, from a made-up game (src/sim-game.js).
(function () {
  const { Recorder } = window.SCDEMO.model;
  const game = window.SCDEMO.sim.createGame();
  const recorder = new Recorder(null);   // null: nothing is kept anywhere, the logbook lives in this page only
  const sockets = new Set();
  const send = (msg) => { const data = JSON.stringify(msg); for (const s of sockets) if (s.onmessage) s.onmessage({ data }); };

  let last = Date.now(), lastSnap = 0;
  function tick() {
    const now = Date.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
    const { snap, log, sample } = recorder.update(game.tick(dt), 'connected');
    if (log.length) send({ type: 'log', log });
    if (sample) send({ type: 'sample', sample });
    if (log.length || now - lastSnap >= 95) { lastSnap = now; send({ type: 'snap', snap }); }
  }
  tick();
  setInterval(tick, 50);

  // The page's socket to the app.
  window.WebSocket = function () {
    sockets.add(this);
    setTimeout(() => { if (this.onopen) this.onopen(); }, 0);
    this.close = () => sockets.delete(this);
  };

  // The page's requests to the app.
  const config = { addr: 'made-up game (demo)', hasPassphrase: true, port: 0 };
  const realFetch = window.fetch.bind(window);
  window.fetch = function (url, opts) {
    const path = String(url);
    if (!path.startsWith('api/')) return realFetch(url, opts);
    let body = { ok: true };
    if (path === 'api/start') body = { config, snap: recorder.snap, log: recorder.log, history: recorder.history };
    else if (path === 'api/config') body = opts && opts.method === 'POST' ? { ok: true, config } : config;
    else if (path === 'api/logbook') body = recorder.book;
    else if (path === 'api/session/reset') { recorder.reset(); send({ type: 'reset' }); }
    else if (path === 'api/logbook/clear') recorder.clearBook();
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }));
  };

  // The row of buttons that plays the game.
  const KEYS = [['tour', 'TOUR', 'Let the demo play by itself'], ['foot', 'ON FOOT', 'Leave the seat'], ['fly', 'FLY', 'Take the pilot seat and fly in atmosphere'], ['space', 'TO SPACE', 'Climb out to open space'],
    ['quantum', 'QUANTUM', 'Quantum travel to the other city'], ['land', 'LAND', 'Come down and land'], ['fight', 'FIGHT', 'Start or end a fight'], ['hit', 'TAKE A HIT', 'One hit on the shields or hull'],
    ['missile', 'MISSILE', 'A missile warning'], ['rover', 'DRIVE', 'Drive a ground vehicle'], ['turret', 'TURRET', 'Man a turret'], ['hurt', 'GET HURT', 'Lose health: three times puts you down'], ['heal', 'HEAL', 'Back to full health'],
    ['gear', 'GEAR', 'Raise or lower the landing gear in flight'], ['lights', 'LIGHTS', 'Vehicle lights on or off']];
  function bar() {
    const el = document.createElement('div');
    el.id = 'demo';
    el.innerHTML = '<b>DEMO</b><span>made-up game: press a key to change what the pilot is doing</span>'
      + KEYS.map(([k, label, tip]) => `<button data-key="${k}" title="${tip}">${label}</button>`).join('');
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-key]'); if (b) { game.press(b.dataset.key); paint(); } });
    document.body.insertBefore(el, document.body.firstChild);
    const paint = () => { const lit = game.lit(); for (const b of el.querySelectorAll('[data-key]')) b.classList.toggle('on', !!lit[b.dataset.key]); };
    paint(); setInterval(paint, 300);
  }
  if (document.body) bar(); else document.addEventListener('DOMContentLoaded', bar);
})();
