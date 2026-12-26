# Spindle City

**An open-source browser game about walking, driving and getting to know three Massachusetts cities.**

[Play it now](https://sdefendre.github.io/spindle-city/) · [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Credits](CREDITS.md) · [Issues](https://github.com/Sdefendre/spindle-city/issues)

[![CI](https://github.com/Sdefendre/spindle-city/actions/workflows/ci.yml/badge.svg)](https://github.com/Sdefendre/spindle-city/actions/workflows/ci.yml)

![Spindle City at night: a brick street lit by streetlights, HUD hidden](docs/evidence/night-lights/after/desktop.png)

Spindle City is a static Three.js game set on real OpenStreetMap streets in Fall River, New Bedford and Boston, Massachusetts. Walk the sidewalks, choose one of four EVs, drive the mapped roads, follow a GPS route, run courier jobs and watch the city go from daylight to streetlights. There is no build step, no bundler and no server: `dist/` is the source, and any static file host can serve it.

Fall River is **Spindle City**, New Bedford is **Harbor City** and Boston is **Hub City**. Each destination has its own map, missions, records and discoveries.

### Boston and the city passport

Select **Choose a different city → Boston** on the start screen or open the game with `?city=boston`. Drive from Beacon Hill to the North End or across the river to the Charlestown Navy Yard. In the map, choose a GPS destination or use **Explore landmarks** to jump to a viewing spot with your car parked nearby.

Visit the five designated stops in a city to earn its passport stamp. Boston follows the [OpenCities tour](https://github.com/william-wei-zhu/opencities/blob/8361d4a316e2835ee2ced17022f0feace73baf36/places/us/boston/place.json) through Faneuil Hall, Old North Church, Massachusetts State House, USS Constitution and Trinity Church, in any order. Boston City Hall and Custom House Tower bring the full discovery count to seven. Existing discoveries in the original two cities count toward their stamps. Resetting exploration clears the current city's stamp and discoveries.

[Watch a Boston drive and tour](docs/evidence/opencities/boston.mp4) · [See the street map](docs/evidence/opencities/after/map-desktop.png)

Boston uses a bounded extract. Building footprints, roof sections, park trees, waterways and elevation come from OpenCities. Road names, junctions and one-way directions come from OpenStreetMap. The renderer simplifies roofs and façades, omits underground roads and keeps the driving surface flat.

![Model Y, Model 3, Model X and Cybertruck](docs/evidence/realism/lineup.jpg)

## Honest status

This is a playable prototype, not a finished game. What is missing is listed in the [roadmap](ROADMAP.md) rather than implied away:

- Signal timing is procedural, not live municipal data. Ambient traffic uses directed lanes and yields at junctions. Auto drive previews distance and estimated time, shows upcoming turns and slows before bends. For landmarks off the road network it shows the remaining distance from a nearby road stop. It follows a road graph but does not model signal phases or turn restrictions.
- Vehicle damage lasts for the current session. Cash, mission progress and time-trial records are saved locally per city.
- Buildings are exterior-only; there are no interiors.
- No frame rate or device performance is claimed anywhere in this repo. Measure it yourself with `?lights=off` and the quality presets.
- The controller mapping has unit tests but has not been checked against physical hardware in this repo.

## Features

| Area | What works today |
| --- | --- |
| Three cities | Fall River, New Bedford and Boston, each a separate bounded map with streets, footprints, parks, coastline and water. Switching cities reloads the map and keeps separate discovery saves. |
| On foot | Third- and first-person walking, camera-relative movement, sprint, drag or arrow-key look, wheel zoom, building/water/prop collisions. |
| Driving | Enter and exit the car, fixed-step bicycle model with swept-box collision, 27 m/s on highways and 18 m/s elsewhere, hard brake, reverse, boost with a recharge meter. |
| Car feel | Speed-linked chase camera and FOV, body roll and pitch, brake and reverse lights, impact shake, all disabled under `prefers-reduced-motion`. |
| Traffic | Cars turn, queue at signals, stop for walkers and honk when blocked. Walkers wait at curbs and run from speeding vehicles and pursuits. |
| Pedestrians | Sidewalk crowds with recycling around the player, plus cannon-es knock-down physics and up to seven nearby animated models from tevy and MakeHuman. |
| Navigation | Minimap, full driving display, seven landmarks per city, discovery progress saved locally, highway access buttons, auto drive over a directed road graph. |
| Courier jobs | Pick up at an orange beacon, deliver to a green one before the timer ends, get paid, keep the cash in local storage. |
| Weather | Clear, overcast, evening rain and morning fog follow the game clock. Fully wet roads reduce braking force by 20%, including reverse-key braking. Leave extra stopping distance until the road dries. Force a front with `?weather=clear`, `overcast`, `rain` or `fog`. |
| Time of day | A 20-minute game day, `N` skips three hours, night streetlights run as a deferred screen-space pass (`?lights=off` to compare). |
| Input | Keyboard, touch (stick, pedals, gear, boost, run, interact) and W3C standard gamepads. |
| Presentation | Quality presets (auto / high / balanced / mobile), contact AO, optics pass, filmic tonemapping, `C` for a HUD-free cinematic view. |
| Install | Web manifest and service worker for an installable Home Screen app. The shell is cached; models, maps and audio are not, so it is not fully offline. |

More screenshots and clips live in [`docs/evidence/`](docs/evidence/).

## Controls

### Keyboard

| Key | On foot | In a car |
| --- | --- | --- |
| `W` `A` `S` `D` | walk and strafe | throttle, steer, brake and reverse |
| `↑` `↓` | walk forward and back | throttle and brake |
| `←` `→` | turn the view | turn the view |
| `Shift` | sprint | boost while the meter lasts |
| `Space` | — | hard brake; steer at speed to slide |
| `E` | get into the nearby car, inspect a landmark | step out |
| `V` | third person ↔ first person | chase camera ↔ cockpit |
| `Q` (hold) | | look back |
| `M` | open or close the map | open or close the map |
| `P` | enter photo mode | use G for grid, F to cycle filters, H to hide controls and Esc to exit |
| `F` | open the map to pick an auto-drive destination | start or cancel auto drive |
| `G` | cycle the GPS target through the city's landmarks | same |
| `N` | skip three hours | same |
| `C` | hide or show the HUD (cinematic) | same |
| `Esc` | close a panel, otherwise pause and open Settings | same |
| `F3` | measured FPS, frame time and active graphics tier (`?perf` at launch) | same |
| Drag / wheel | look around / zoom the chase camera | same |

Pause to change graphics, camera, speed units, reduced motion, HUD contrast and directional sound captions. Open Controls & audio (H) from Settings or while playing for the master, music and effects levels, station and current key bindings. Keyboard controls below the display settings can be reassigned; selecting a key in use swaps the two. Preferences stay on this device. Auto starts at High on desktop and Mobile on coarse pointers, then reduces the world budget or resolution under sustained load. Auto waits three active seconds after startup or a change, then requires six seconds of pressure credit. It compares erratic delivery with focused pause/map timing, protects steady 30 Hz unless idle was faster, and backs off after repeated drops. Desktop Auto keeps the same shader paths: at Mobile density it reduces shadows to 1024 px and skips bloom, ambient occlusion, screen-space lamps and optics, but retains HDR output unless disabled. Fixed presets disable adaptation. Fixed Mobile and touch Auto render directly without post-processing. This skips screen-space lamp pools and the anti-aliasing (AA) pass, so lamps still glow but street lighting is flatter and edges can look jagged. Desktop browsers can retain native canvas AA on the direct path.

### Touch

| Control | Action |
| --- | --- |
| Left stick | walk or steer |
| Drag the scene | look around |
| View button | tap to change view, hold to look back in a car |
| `GO` (hold) | accelerate |
| `BRAKE` (hold) | brake; steer at speed to slide; stop first, then `D`/`R` to change direction |
| `BOOST` (hold) | boost |
| `RUN` (hold) | sprint on foot |
| `DRIVE` | get in or step out |

### Gamepad

The game accepts only the W3C `standard` mapping (Xbox and PlayStation layouts in current Chrome, Edge and Safari). Plug in or pair a controller, then press a button: browsers hide gamepads until then. A non-standard mapping is reported on the start screen and in the pause panel, and the controller is ignored.

| Input | Action |
| --- | --- |
| Left stick | walk or steer |
| Right stick | look (the car camera stops auto-following for 1.5 s) |
| RT / R2 | accelerate |
| LB / L1 | hold to look back in a car |
| LT / L2 | brake; squeeze fully and steer at speed to slide; hold once stopped to reverse |
| A / ✕ | interact, enter or exit the car, confirm in menus |
| B / ○ | close or back |
| X / □ · Y / △ | camera view · map |
| L3 · Start / Options | sprint · pause and resume |
| D-pad | menu focus; ◀ ▶ change the focused list |
| Left stick fully forward | boost while driving |

Any stick or trigger input cancels auto drive. After a connect, reconnect, overlay change or pause, the controller is ignored until every input is released. A disconnect or hidden tab stops all motion and pauses the game, which never resumes on its own.

## Tech stack

| Layer | What is used |
| --- | --- |
| Renderer | Three.js r180, vendored in `dist/vendor/` (MIT), with GLTFLoader, HDRLoader and RGBELoader |
| Physics | cannon-es, vendored in `dist/vendor/` (MIT), for pedestrian knock-downs |
| Map data | OpenStreetMap and OpenCities, prepared offline as local ODbL map assets |
| App code | Plain ES modules and Canvas 2D. No bundler, no package.json, no framework |
| Audio | WebAudio synthesis for the car and road, plus licensed clips on the deployed site |
| PWA | `manifest.webmanifest` and a hand-written service worker |
| Tests | The Node.js built-in test runner (`node:test`) |

Everything runs client-side. There is no backend, no account and no telemetry.

## Architecture

`dist/` is both the source and the deployable site. `index.html` loads three classic scripts (`cities.js`, `geography.js`, `app.js`), then `entry3d.js` as a module; that boots the city and imports the rest.

| Module | Responsibility |
| --- | --- |
| `entry3d.js` | Boot: loads the selected city's map script, builds `Geo`, imports the game. |
| `cities.js` | Per-city config: map asset, spawn, landmarks, highway access, branding. |
| `passport.js` | Destination picker, city stamps and per-city discovery records. |
| `opencities.js` | Renders the imported building sections, tiled façades and Boston landmarks in the city's existing geometry batches. |
| `geography.js` | `Geo`: parses map data, road and landmark lookup, `blocked()` polygon tests. |
| `play3d.js` | Main loop and glue: input, camera, character, car enter/exit, HUD, map, pause. |
| `city3d.js` | Builds the 3D city (terrain, roads, buildings, water, lamps, sky); re-exports Three. |
| `architecture.js` | Façade batches (brick, stone, clapboard, glass) and named landmark buildings. |
| `street-detail.js` | Instanced curbs, benches, bins, hydrants, drains and crosswalks, with colliders. |
| `fall-river-landmarks.js` | Reference-inspired Braga Bridge geometry anchored to the mapped roads. |
| `character.js` | Procedural articulated character rig, also used for light pedestrians. |
| `character-model.js` | Replaces the player rig with the detailed GLB once it decodes. |
| `npc-model.js` | Animated pedestrian pool with distance-based reassignment. |
| `traffic-models.js` | Eight locally hosted civilian vehicles with shared geometry and individual finishes. |
| `pedestrians.js` | Sidewalk crowd routing, recycling and visibility. |
| `pedestrian-physics.js` | cannon-es ragdoll-style knock-down physics for pedestrians. |
| `vehicles.js`, `ev-selector.js` | Player EV loading, wheel animation, runtime materials and selection. |
| `cockpit.js`, `cockpit-*.js` | Driver camera, cabin, wheel, mirrors and instruments. |
| `preferences.js` | Sound and graphics preferences, including migration from earlier saves. |
| `driving-view.js` | Canvas minimap and driving display with roads, actors and the active route. |
| `route-planner.js` | Directed road graph and route search that honours OSM `oneway` tags. |
| `driving.js` | Fixed-step bicycle model and swept-box collision, in metres. |
| `player-car.js` | Adapter between `driving.js` and map units; builds the per-city collision world. |
| `drive-feel.js` | Chase camera, FOV, body roll, brake lights and impact shake. |
| `traffic.js`, `lanes.js`, `traffic-core.js`, `signals.js` | Directed lane following, signals, crossings and yielding. Ambient budgets (cars / walkers / signal heads): high 45 / 24 / 40, balanced 28 / 16 / 24, mobile 16 / 10 / 12. Auto selects mobile on coarse pointers and high otherwise. Parked and police vehicles are separate. |
| `presentation.js` | Post pass: MSAA, contact AO, optics, tonemapping, vignette and the night lamp pass. |
| `extras.js` | Day/night cycle, GPS ribbon, courier jobs, cash and the time skip. |
| `audio.js` | WebAudio synthesis and licensed clips, one context, bounded voices. |
| `gamepad.js` | DOM-free W3C standard gamepad state machine, covered by the unit tests. |
| `game.js` | Legacy 2D map prototype. Not loaded by `index.html`. |
| `app.js` | Checks for updates, applies them at the title screen and pauses the game in the background. |
| `sw.js` | Service worker shell and asset cache. Bump `VERSION` when shipped files change. |
| `style.css` | HUD, overlays, responsive and touch layout. |

Two conventions matter when contributing. Large, dense modules (`play3d.js` in particular) are shared by parallel work, so new features go in new modules and hook in through the context object at the bottom of `play3d.js`, the way `extras.js` does. And `dist/` is shipped as-is, so the service worker version must be bumped whenever a cached file changes.

### Game updates

When online, the game checks for a new release at launch, every five minutes while visible, and on returning to the game or reconnecting if at least a minute has passed since the last check. The title screen reloads automatically when a new worker takes control. If you have already started playing, you can finish your session and get the update next launch, or choose **Pause → Reload now** to return to the title screen. Saved progress and settings stay on the device.

The service worker asks the server to validate page and code requests even when the browser has a recent copy. Cached files provide an offline fallback, but a complete offline game still depends on which maps and assets have loaded.

## Street jobs and repairs

Open **Driving display** (M or the controller map button) while driving. In **Street jobs**, pick a job or stop the current one. Use the same map controls with touch, keyboard or D-pad and confirm. The GPS ribbon and map show the next target. Exiting the car, wrecking it, getting busted or using travel shortcuts ends a street job.

- **Taxi fare**: stop beside the passenger and again at drop-off. The meter starts at pickup. Distance sets the base fare; faster trips and less damage earn a bigger tip.
- **Time trial**: drive through the start gate, then clear the numbered sequence of checkpoints. The map lists your five fastest runs for the city. The approach to the gate does not count.
- **Fragile freight**: deliver ceramics before the clock expires. Every five points of damage take another second off the clock.
- **Getaway**: start with at least two stars, lose the heat and reach the garage.

Step out and enter a civilian compact, pickup, cargo van or sports coupe for different steering, acceleration and speed. Impacts wear down the car. At zero health, switch cars or request roadside service on the map. The green **+** marks the garage. Use **Route to garage**, then open the map there to repair and respray for $75. Repairing damage while police are searching removes one star, once per visit with a 12-second cooldown. Roadside service and Getaway never lower heat.

## Missions and waypoints

Three starter missions and an optional relay run in all three cities, each starting at a gold beacon on the road beside a mapped landmark (`places`). Drive or walk into one and press **E**, **A** on a controller, or tap **Start mission**. The first starter and the optional relay are available immediately. Passing a starter unlocks the next one.

- **Morning Edition** (timed delivery): collect a bundle at one landmark and deliver it across downtown. The clock starts at pickup, and leaving the car for more than 12 s fails it.
- **Harbor Lights** (checkpoint drive): drive a timed run of up to ten checkpoints along a planned waterfront road route.
- **Field Notes** (on-foot scouting): walk to landmarks, hold still for 1.5 s to take each photo, then get into any car.

- **Spindle to Bay** in Fall River, **Salt & Cobbles** in New Bedford and **Back Bay Dispatch** in Boston combine a checkpoint drive, an on-foot survey and a timed delivery.

Street jobs track personal bests separately in each city. Improving a record pays the difference in pace bonuses. Auto drive cancels a street job. Existing top-five trial times carry over.

Rules live in `dist/mission-core.js`. It is pure and has no DOM, so `tests/missions.test.mjs` covers it: objective progression, the timer and abandon fail paths, the reward being paid once, unlocks, and the save round trip. The starter missions are data in `dist/mission-data.js`. Their timers come from route length: deliveries allow 6.5 m/s plus 30 s, checkpoint runs 8.5 m/s plus 25 s, against an 18 m/s city top speed. `dist/missions.js` adds the world markers, the objective HUD (hidden in C cinematic mode), pass/fail banners with retry, and synthesized sound cues.

Cash is the same wallet courier jobs use in `extras.js`. Courier jobs pause while a mission is active. The active objective drives the GPS ribbon. Clicking or tapping the full map in street view sets a custom waypoint, snapped to the nearest drivable road. It shows on the minimap, the full map, as a violet 3D pillar and on the GPS route. Click the pin or use **Clear waypoint** to remove it.

Progress is saved per city in `localStorage` under `spindle-missions-v1:<city>`. The pause menu shows a summary and offers **Abandon mission** and **Reset mission progress** (two taps; this also clears cash).

## Wanted level and police pursuit

`dist/wanted.js` adds an original heat system (0–5 stars) and police pursuit; the pure rules live in `dist/wanted-core.js` (tested by `tests/wanted-core.test.mjs`).

- **Heat**: knocking down a pedestrian, hard crashes into traffic, ramming a police cruiser and speeding in view of police raise heat. Right after an offence police know where you are; once they lose line of sight (stars blink, `SEARCHING`) heat cools after a few seconds and you **evade** (small cash reward from two stars).
- **Police**: procedural white/navy cruisers with generic `POLICE` text and an emissive red/blue lightbar (plus a cheap glow sprite, larger at night). They spawn off-screen on nearby roads, follow the road graph (route refresh about every second), seek directly when close, avoid traffic, reverse out when wedged and box you in. From three stars a cruiser may block the road ahead. Officers step out beside a stopped player.
- **Busted**: stay stopped beside police for three seconds and you are released at a precinct near the closest landmark, minus 10–20% of your cash.
- **Caps** per graphics preset: up to 3 cruisers on mobile, 4 balanced, 6 high. Pursuit freezes while paused or on the map; the stars hide in cinematic mode (C).
- **Siren**: WebAudio-synthesised wail/yelp, louder with distance to the nearest cruiser, silent when sound is off.
- **Debug**: `?wanted=3` starts at a given level; `window.spindleWanted` exposes state for testing.

## Run locally

ES modules need an HTTP origin; opening `dist/index.html` from the filesystem will not work. WebGL 2 is required.

```sh
npx serve dist
# or
python3 -m http.server 8000 -d dist
```

Then open the printed URL (for example <http://localhost:3000> or <http://localhost:8000>). Append `?lights=off` to disable the night streetlight pass when comparing performance.

### Regenerate the Boston map

The game ships with the generated [Boston map](dist/assets/boston-map.js). To rebuild it, use Python 3.9+, Shapely 2 with GEOS 3.10+ and curl. Run these commands from the project root in a Python environment with Shapely installed.

```sh
python3 scripts/prepare-opencities.py --fetch
node --test tests/passport.test.mjs tests/neon-mission.test.mjs tests/activities.test.mjs
```

The importer pins the OpenCities revision and fetches current street geometry from Overpass. Omit `--fetch` to reuse the inputs in `data/opencities/boston/`. Street IDs can change when roads are remapped. Check the [source record](dist/assets/boston-map-source.json), the tour approaches and the activity routes before shipping a refresh.

## Tests

```sh
node --test tests/*.mjs
```

Run the suite with Node.js 22. It uses Node’s built-in test runner without an install step. Coverage includes driving and collisions, traffic, pedestrians, controller input, missions and wanted levels, audio and radio, weather and the sky, photo mode, and settings.

[CI](.github/workflows/ci.yml) syntax-checks the shipped modules and test files before running the unit suite on pull requests and pushes to `main`.

## Roadmap

The current game includes starter missions, police pursuit, audio and radio, weather, photo mode, and side activities. Use the roadmap for the remaining work and acceptance criteria.

The full, honest list with acceptance criteria lives in [ROADMAP.md](ROADMAP.md) and as GitHub issues labelled [`roadmap`](https://github.com/Sdefendre/spindle-city/issues?q=is%3Aissue+label%3Aroadmap). Issues marked `good first issue` are genuinely small and self-contained.

## Credits and attribution

Full details, including per-file sources, are in [CREDITS.md](CREDITS.md), `dist/assets/visual-sources.json` and the license files next to each asset.

| Asset or data | Source | License |
| --- | --- | --- |
| Map geometry, roads, buildings, water, parks | © OpenStreetMap contributors | ODbL 1.0 |
| Boston scene and elevation | [OpenCities and its data contributors](CREDITS.md#map-data) | ODbL 1.0 |
| Brick, asphalt, concrete and sidewalk textures; sunset HDR | Poly Haven | CC0 |
| EV exterior models | [Sketchfab community artists](dist/assets/models/ev/CREDITS.txt) | CC BY 4.0 |
| Cockpit | Original Three.js geometry | MIT |
| Player and pedestrian characters | MakeHuman-derived assets, exported with Ara 3D Gen | CC0 |
| Character animation | CMU Graphics Lab Motion Capture Database | Free to use with acknowledgement |
| Three.js r180, GLTFLoader, HDRLoader, RGBELoader | three.js authors | MIT |
| cannon-es | cannon-es contributors | MIT |
| Audio clips on the deployed site | see the deployed `assets/audio/sources.json` | CC0 and CC BY 3.0 |

Map data © OpenStreetMap contributors, available under the [Open Database License](https://www.openstreetmap.org/copyright). The attribution also stays visible in the game itself.

## License

[MIT](LICENSE) © Steve Defendre. Third-party assets keep their own licenses, listed above.

Long-form development history, including what was validated in each graphics pass and what was not, is in [docs/DEVELOPMENT_NOTES.md](docs/DEVELOPMENT_NOTES.md).

### Terrain and navigation

Open the map with **M** and select **Street map** to see shaded relief and your estimated elevation. Choose a destination while driving to preview the terrain profile from your position to the destination. The profile uses feet with mph and metres with km/h. The driving visualization also projects streets and traffic relative to the ground under the car. Elevation is approximate and does not change vehicle handling or collisions. Fall River and New Bedford use local USGS grids. Boston uses a resampled OpenCities grid. Navigation falls back to a flat map if elevation is unavailable.

### Choosing an electric vehicle

Choose Model Y, Model 3, Model X or Cybertruck on the welcome screen. During
a drive, use the model dropdown beside the speedometer to swap your personal
EV. The selection persists across cities on this device when browser storage
is available. Damage, paint and driving state stay with your existing car.
The four EVs share a gameplay footprint and handling model. Their first-person
interiors are original interpretations of each car. Model Y has wood trim,
Model 3 has a woven dash, Model X has an open yoke and instrument cluster,
and Cybertruck has a faceted dash and squared wheel. Civilian interiors vary
by body class. Drag to look around, hold **Q** for a clear view behind you
or press **C** to hide the HUD. Both side mirrors and the rearview mirror
sample one wide rear camera at a lower refresh rate than the windshield.

### Rebuilding the Blender assets

The game serves prebuilt assets. Blender is needed only for editing them.
On Apple Silicon, use a separate Python 3.11 environment from the repo root.

```sh
uv venv --python 3.11 ~/.local/share/spindle-bpy
uv pip install --python ~/.local/share/spindle-bpy/bin/python bpy==4.5.18 numpy==1.26.4
~/.local/share/spindle-bpy/bin/python scripts/bake-storefronts.py
~/.local/share/spindle-bpy/bin/python scripts/bake-canopy.py
for model in y three x truck; do
  ~/.local/share/spindle-bpy/bin/python scripts/build-ev.py outputs/ev-originals "$model"
done
```

The first two scripts use Cycles for storefront and foliage textures. For
vehicles, supply the credited source GLBs named by their Sketchfab UID in
the originals folder. The converter exports scaled, simplified meshes to
`dist/assets/models/ev/`. The game loads the selected model on demand.
See [vehicle sources and changes](dist/assets/models/ev/CREDITS.txt).
