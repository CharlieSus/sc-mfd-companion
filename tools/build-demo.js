// Builds the browser demo in docs/demo (served by GitHub Pages): node tools/build-demo.js
// Run it again after changing anything in web/ or src/, so the demo keeps up with the app.
//
// The demo is the app's own page and its own code for turning game data into display data, put together
// so they run in a web page with a made-up game (src/sim-game.js) in place of the app on your PC:
//   core.js     the app code the demo needs, from src/
//   host.js     the stand-in for the app, and the demo's row of buttons (tools/demo/host.js)
//   app.js, app.css, index.html   the app's page, from web/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DOCS = path.join(ROOT, 'docs');
const OUT = path.join(DOCS, 'demo');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');
const write = (name, text) => fs.writeFileSync(path.join(OUT, name), text);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// The app code, each file wrapped so its require() finds the others. Nothing is read from or written to a disk here.
const MODULES = ['model', 'sim-game'];
write('core.js', '// Made by tools/build-demo.js from src/. Do not edit: change the files in src/ and build again.\n(function () {\n'
  + 'const made = {}, files = {};\n'
  + "function require(name) { const k = name.replace('./', ''); if (k === 'fs') return {}; if (!made[k]) { const module = { exports: {} }; made[k] = module; files[k](module, module.exports, require); } return made[k].exports; }\n"
  + MODULES.map((m) => `files['${m}'] = function (module, exports, require) {\n${read('src', m + '.js')}\n};\n`).join('')
  + "window.SCDEMO = { model: require('./model'), sim: require('./sim-game') };\n})();\n");

write('app.js', read('web', 'app.js'));
write('app.css', read('web', 'app.css') + '\n' + read('tools', 'demo', 'demo.css'));
write('host.js', read('tools', 'demo', 'host.js'));
// The app's page, with the made-up game in front of its own script.
const html = read('web', 'index.html').replace('<title>SC MFD Companion</title>', '<title>SC MFD Companion: demo</title>');
const at = html.lastIndexOf('<script');
if (at < 0) throw new Error('web/index.html has no script tag');
write('index.html', html.slice(0, at) + '<script src="core.js"></script>\n<script src="host.js"></script>\n' + html.slice(at));
// The site's front door goes straight to the demo.
fs.writeFileSync(path.join(DOCS, 'index.html'), '<!doctype html>\n<meta charset="utf-8">\n<title>SC MFD Companion</title>\n<meta http-equiv="refresh" content="0; url=demo/">\n<a href="demo/">Open the demo</a>\n');
console.log('Built docs/demo: ' + fs.readdirSync(OUT).join(', '));
