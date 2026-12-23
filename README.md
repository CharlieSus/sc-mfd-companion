# SC MFD Companion

Multi-function displays (MFDs) for a second monitor, driven by your own Star Citizen telemetry.

It runs on your PC, reads the game's local telemetry service, and shows it in a browser window that you put on your second screen. Nothing is sent anywhere else, and it never presses a key or triggers anything in the game.

Unofficial fan project, not affiliated with Cloud Imperium Games.

**[Try the demo in your browser](https://charliesus.github.io/sc-mfd-companion/demo/)**: the real displays with a made-up game. Press keys such as *Fly*, *Quantum*, *Fight* or *Take a hit* and watch the pages change. Nothing to install.

## Use it with the game

1. Double-click **Start SC MFD Companion.bat**.
2. In the game, open Options, Comms, and find the Game Telemetry passphrase.
3. Press **SETUP**, enter the passphrase, and choose **Save and connect**.
4. Drag the browser window to your second monitor and press **FULL**.

For the performance page, also set "Game Telemetry Debug Info" to Yes in the game.

## The pages

The screen shows one page for what you are doing, and changes by itself while **AUTO** is lit. Pick a page by hand and it stays there until you press AUTO again.

| Page | When | Panels |
| --- | --- | --- |
| On foot | Walking, EVA, downed, or riding in a passenger seat | Vitals, location, contract, event log |
| Flight | Piloting a ship, including quantum travel and mining, salvage or scanning mode | Primary flight, ship systems, route, contract |
| Combat | Piloting in missile mode, or while firing, being hit or under a missile warning, and for 30 seconds after | Primary flight, defense, weapons, ship status |
| Ground | Driving a ground vehicle, hover bike or boat | Drive, ship systems, location, vitals, contract |
| Turret | Manning a turret | Weapons, defense, ship status, vitals |
| Records | Picked by hand | Trends, event log, this session, logbook, performance |
| Setup | Picked by hand | Game connection, new session, empty the logbook, stop the app |

What each panel shows:

| Panel | What it shows |
| --- | --- |
| Primary flight | Speed tape, compass, G with peak, altitude, radar altitude, climb rate, boost, fuel with use and time left, hull and shield dials, gear, VTOL, lights, doors |
| Drive | Speed tape, compass, hull, shields, boost, lights, doors. No altitude or quantum |
| Ship systems | Shield faces around the hull, hull and shield levels, warning panel, power lamps, flight assist lamps |
| Defense | Shield faces, hull and shield levels, the hit, missile, shield and thruster warnings, decoys and noise left |
| Ship status | Warning panel, power lamps, flight assist lamps |
| Weapons | Weapon group, each weapon's power and ready state, firing, aiming settings |
| Route | Where you are, quantum drive state, destination, arrival time, distance left, quantum fuel |
| Location | Where you are, armistice, jurisdiction, CrimeStat, temperature, air, radiation, gravity, pressure outside |
| Vitals | Health, blood oxygen, hunger, thirst, heart rate, body temperature, drugs |
| Contract | Tracked contract with objective and time left, aUEC balance and earnings |
| This session | Time split by activity, and totals: contracts, flights, jumps, distance, top speed, peak G, hits, deaths |
| Event log | Jumps, contracts, damage, deaths, money and location changes as they happen |
| Trends | Lines for the last 5, 15 or 60 minutes. Hover to read every chart at one moment |
| Performance | FPS, frame time by part, video memory, ping, packet loss, server FPS, shard |
| Logbook | Every flight you make, kept between sessions, with time per ship |

The game's telemetry does not include mining or salvage readings, ammunition, targets, scan results or component damage, so there are no pages for them. In mining, salvage or scanning mode the screen stays on the flight page.

The top bar always shows the most serious cautions first, such as MISSILE, HULL, SHIELDS LOW, TERRAIN and HYDROGEN LOW.

## Files

| Path | What it is |
| --- | --- |
| `src/index.js` | The local server |
| `src/telemetry.js`, `src/proto.js`, `proto/` | The connection to the game |
| `src/model.js` | Turns telemetry into display data, session totals, the event log, trends and the logbook |
| `web/` | The displays |
| `config.json` | Your settings, including the passphrase. Created on first save, never shared |
| `data/logbook.json` | Your logbook |
