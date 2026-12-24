# SC MFD Companion

A glass-cockpit flight display for your second monitor, driven by your own Star Citizen telemetry.

![The flight page: speed tape, compass, altitude tape, ship systems, route and contract](docs/screenshots/flight.png)

It runs on your PC, reads the game's local telemetry service, and shows it in a browser window that you put on your second screen. The page changes by itself to fit what you are doing: walking, flying, fighting, driving or manning a turret.

- **Free**, and it stays on your PC. Nothing is sent anywhere else.
- **Read-only.** It never presses a key or triggers anything in the game.
- **Wide or vertical.** Turn the monitor on its side and the layout follows.

**[Try the demo in your browser](https://charliesus.github.io/sc-mfd-companion/demo/)**: the real displays with a made-up game. Press keys such as *Fly*, *Quantum*, *Fight* or *Take a hit* and watch the pages change. Nothing to install.

Unofficial fan project, not affiliated with Cloud Imperium Games.

## Get started

You need Windows and [Node.js](https://nodejs.org) (the LTS version). If Node.js is missing, the start file tells you and opens its download page.

1. On this page choose **Code**, then **Download ZIP**, and unzip it anywhere.
2. Double-click **Start SC MFD Companion.bat**. The first run downloads what the app needs, which takes about a minute. Your browser then opens the display.
3. In the game, open Options, Comms, and find the Game Telemetry passphrase.
4. On the display press **SETUP**, enter the passphrase, and choose **Save and connect**.
5. Drag the browser window to your second monitor and press **FULL**.

For the performance panel, also set "Game Telemetry Debug Info" to Yes in the game.

To stop the app, press **SETUP** and choose to stop it, or close its minimized window.

## The pages

One page is shown at a time. While **AUTO** is lit the display picks the page for you. Pick a page by hand and it stays there until you press AUTO again.

### Flight

Shown while you pilot a ship, including quantum travel and mining, salvage or scanning mode. The picture at the top of this page is the flight page in atmosphere. In open space the game reports no compass heading, so the compass is hidden:

![The flight page during a quantum jump](docs/screenshots/quantum.png)

### Combat

Shown while you pilot in missile mode, or while firing, being hit or under a missile warning, and for 30 seconds after.

![The combat page: flight display, shield faces, weapons and ship status](docs/screenshots/combat.png)

### Turret

Shown while you man a turret.

![The turret page: weapons, defense, ship status and vitals](docs/screenshots/turret.png)

### Ground

Shown while you drive a ground vehicle, hover bike or boat.

![The ground page: drive display, vehicle systems, location, vitals and contract](docs/screenshots/ground.png)

### On foot

Shown while you walk, float in EVA, are downed, or ride in a passenger seat.

![The on foot page: vitals, location, contract and event log](docs/screenshots/on-foot.png)

### Records

Picked by hand. Trends for the last 5, 15 or 60 minutes, this session's totals, a logbook of every flight that is kept between sessions, and game performance.

![The records page: trends, event log, session totals, logbook and performance](docs/screenshots/records.png)

### Setup

Picked by hand. The game connection, start a new session, empty the logbook, and stop the app.

## Vertical monitors

When the window is taller than it is wide, every page rearranges itself: the main instrument runs across the top and the other panels sit in rows underneath.

<p>
  <img src="docs/screenshots/vertical-flight.png" width="32%" alt="The flight page on a vertical monitor">
  <img src="docs/screenshots/vertical-combat.png" width="32%" alt="The combat page on a vertical monitor">
  <img src="docs/screenshots/vertical-on-foot.png" width="32%" alt="The on foot page on a vertical monitor">
</p>

## What each panel shows

| Panel | What it shows |
| --- | --- |
| Primary flight | Speed tape, compass, G with peak, altitude, radar altitude, climb rate, boost, fuel with use and time left, hull and shield dials, gear, VTOL, lights, doors |
| Drive | Speed tape, compass, G with peak, hull, shield, boost and fuel dials, lights, doors. No altitude or quantum |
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

The strip across the top shows the game link, the page, and the few things that matter most right now. The line under it shows cautions, most serious first, such as MISSILE, HULL, SHIELDS LOW, TERRAIN and HYDROGEN LOW.

## What it cannot show

The display can only show what the game's telemetry sends. That does not include:

- Pitch, roll or yaw, so there is no artificial horizon.
- A compass heading in open space. It returns near a planet or moon.
- Mining or salvage readings, ammunition, targets, scan results or component damage. In mining, salvage or scanning mode the screen stays on the flight page.

## Files

| Path | What it is |
| --- | --- |
| `Start SC MFD Companion.bat` | Starts the app and opens the display |
| `src/index.js` | The local server |
| `src/telemetry.js`, `src/proto.js`, `proto/` | The connection to the game |
| `src/model.js` | Turns telemetry into display data, session totals, the event log, trends and the logbook |
| `web/` | The displays |
| `licenses/` | The Star Citizen Developer Terms and notices for the telemetry definitions |
| `config.json` | Your settings, including the passphrase. Created on first save, never shared |
| `data/logbook.json` | Your logbook |
