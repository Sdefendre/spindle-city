# Spindle City

**An open-source browser game about walking, driving and getting to know three Massachusetts cities.**

[Play it now](https://sdefendre.github.io/spindle-city/) · [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Credits](CREDITS.md) · [Issues](https://github.com/Sdefendre/spindle-city/issues)

[![CI](https://github.com/Sdefendre/spindle-city/actions/workflows/ci.yml/badge.svg)](https://github.com/Sdefendre/spindle-city/actions/workflows/ci.yml)

![Spindle City: driving down South Main Street in Fall River](docs/evidence/rewrite-from-scratch/after/desktop-gpu-path.png)

Spindle City is a static WebGL 2 game set on real OpenStreetMap streets in Fall River, New Bedford and Boston, Massachusetts. Walk the sidewalks, choose one of four EVs, drive the mapped roads, follow a GPS route, meet locals and watch the city go from daylight to streetlights. Any static file host can serve `dist/` directly. The Pages workflow also bundles the game modules to reduce startup requests.

Fall River is **Spindle City**, New Bedford is **Harbor City** and Boston is **Hub City**. Each destination has its own map, residents and discoveries.

### Boston and the city passport

Select **Choose a different city → Boston** on the start screen or open the game with `?city=boston`. Drive from Beacon Hill to the North End or across the river to the Charlestown Navy Yard. In the map, choose a GPS destination or use **Explore landmarks** to jump to a viewing spot with your car parked nearby.

Visit the five designated stops in a city to earn its passport stamp. Boston follows the [OpenCities tour](https://github.com/william-wei-zhu/opencities/blob/8361d4a316e2835ee2ced17022f0feace73baf36/places/us/boston/place.json) through Faneuil Hall, Old North Church, Massachusetts State House, USS Constitution and Trinity Church, in any order. Boston City Hall and Custom House Tower bring the full discovery count to seven. Existing discoveries in the original two cities count toward their stamps. Resetting exploration clears the current city's stamp and discoveries.

[Watch a Boston drive and tour](docs/evidence/opencities/boston.mp4) · [See the street map](docs/evidence/opencities/after/map-desktop.png)

Boston uses a bounded extract. Building footprints, roof sections, park trees, waterways and elevation come from OpenCities. Road names, junctions and one-way directions come from OpenStreetMap. The renderer simplifies roofs and façades, omits underground roads and keeps the driving surface flat.

![Model Y, Model 3, Model X and Cybertruck](docs/evidence/realism/lineup.jpg)

## Honest status

This is a playable prototype, not a finished game. What is missing is listed in the [roadmap](ROADMAP.md) rather than implied away:

- Signal timing is procedural, not live municipal data. Ambient traffic uses directed lanes and yields at junctions. Auto drive previews distance and estimated time, shows upcoming turns and slows before bends. For landmarks off the road network it shows the remaining distance from a nearby road stop. It follows a road graph but does not model signal phases or turn restrictions.
- Vehicle damage lasts for the current session. Repairs are free. Discovery and clock saves are local to each city.
- Buildings are exterior-only; there are no interiors.
- Performance varies by device. See the [engine rewrite notes](docs/evidence/rewrite-from-scratch/README.md) for measurements and known differences from the earlier Three.js version.
- The controller mapping has unit tests but has not been checked against physical hardware in this repo.

## Features

| Area | What works today |
| --- | --- |
| Three cities | Fall River, New Bedford and Boston, each a separate bounded map with streets, footprints, parks, coastline and water. Switching cities reloads the map and keeps separate discovery saves. |
| On foot | Third- and first-person walking, camera-relative movement, sprint, drag or arrow-key look, wheel zoom, building/water/prop collisions. |
| Driving | Enter and exit the car, fixed-step bicycle model with swept-box collision, 27 m/s on highways and 18 m/s elsewhere, hard brake, reverse, boost with a recharge meter. |
| Car feel | Speed-linked chase camera and FOV, body roll and pitch, brake and reverse lights, impact shake, all disabled under `prefers-reduced-motion`. |
| Traffic | Cars turn, queue at signals, stop for walkers and honk when blocked. Walkers wait at curbs and run from speeding vehicles. |
| Pedestrians | Sidewalk crowds with recycling around the player, simple knock-down motion and up to seven nearby animated models from tevy and MakeHuman. |
| Navigation | Minimap, full driving display, seven landmarks per city, discovery progress saved locally, highway access buttons, auto drive over a directed road graph. |
| Conversations | Locals greet you on approach. Type a question or pick a topic immediately. Open-ended generation is optional. |
| Weather | Clear, overcast, evening rain and morning fog follow the game clock. Fully wet roads reduce braking force by 20%, including reverse-key braking. Leave extra stopping distance until the road dries. Force a front with `?weather=clear`, `overcast`, `rain` or `fog`. |
| Time of day | A 20-minute game day, `N` skips three hours, `?hour=21` starts at a chosen time, and streetlights light the ground and walls (`?lights=off` to compare). |
| Input | Keyboard, touch (stick, pedals, gear, boost, run, interact) and W3C standard gamepads. |
| Presentation | Quality presets (auto / high / balanced / mobile), sun shadows, filmic tonemapping, a light vignette and night bloom, `C` for a HUD-free cinematic view. |
| Install | Web manifest and service worker for an installable Home Screen app. The shell and a limited set of assets are cached. Full offline play is unavailable. |

More screenshots and clips live in [`docs/evidence/`](docs/evidence/). Folders other than `rewrite-from-scratch` show the earlier Three.js version.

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
| `T` | talk to the nearest local | — |
| `V` | third person ↔ first person | chase camera ↔ cockpit |
| `Q` (hold) | | look back |
| `M` | open or close the map | open or close the map |
| `P` | enter photo mode | use G for grid, F to cycle filters, H to hide controls and Esc to exit |
| `F` | open the map to pick an auto-drive destination | start or cancel auto drive |
| `G` | cycle the GPS target through the city's landmarks | same |
| `N` | skip three hours | same |
| `C` | hide or show the HUD (cinematic) | same |
| `Esc` | close a panel, otherwise pause and open Settings | same |
| `F3` | measured FPS, frame time, active graphics tier and draw calls (`?perf` at launch) | same |
| Drag / wheel | look around / zoom the chase camera | same |

Pause to change graphics, camera, speed units, reduced motion, HUD contrast and directional sound captions. Open Controls & audio (H) from Settings or while playing for the master, music and effects levels, station and current key bindings. Keyboard controls below the display settings can be reassigned; selecting a key in use swaps the two. Preferences stay on this device. Auto starts at High on desktop and Mobile on coarse pointers. When frames are far too slow it lowers the render resolution within about half a second and raises it again gradually. Under longer pressure it also steps down the quality tier. Fixed presets, or `?fixedres`, disable adaptation. Fixed Mobile and touch Auto render directly without post-processing.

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
| Renderer | Custom WebGL 2 renderer in `dist/engine/`, with [earcut](dist/vendor/earcut.js) for triangulation |
| Asset baking | Offline only: three.js r180, meshoptimizer and sharp in `scripts/bake/` |
| Local speech and chat | Kokoro-82M, kokoro-js 1.2.1 + ONNX Runtime, SmolLM2-135M-Instruct and wllama 4.1.0. See [notices](CREDITS.md#optional-on-device-conversations). |
| Physics | The project's own driving model and knock-down motion |
| Map data | OpenStreetMap and OpenCities, prepared offline as local ODbL map assets |
| App code | Plain ES modules and Canvas 2D. Pages uses esbuild 0.28.2 at publication time only. |
| Audio | WebAudio synthesis for the car and road, plus licensed clips on the deployed site |
| PWA | `manifest.webmanifest` and a hand-written service worker |
| Tests | The Node.js built-in test runner (`node:test`) |

Everything runs client-side. There is no backend, no account and no telemetry.

## Architecture

`dist/` is both the source and the deployable site. `index.html` loads the classic scripts `cities.js`, `startup-shell.js` and `app.js`, then `entry3d.js` as a module.

Only three things are needed before the first frame: the game code, the road network with the buildings around the spawn point, and a low-resolution texture set. Characters, vehicles, the cockpit, the rest of the map and voice clips stream in afterwards. Simple stand-in models fill the gap.

| Module | Responsibility |
| --- | --- |
| `entry3d.js` | Boot: fetches the map and textures together, creates the renderer and reports failures. |
| `cities.js` | Per-city config: map asset, spawn, landmarks, highway access, branding. |
| `load-map.js`, `startup-shell.js` | Map fallback and the Retry button for stalled or failed loads. |
| `engine/game.js` | Main loop and glue: movement, car enter/exit, HUD, map, pause. |
| `engine/controls.js` | Keyboard, touch, mouse look and gamepad menus. |
| `engine/renderer.js`, `engine/shaders.js`, `engine/gl.js` | WebGL 2 forward renderer with instancing, a cached sun shadow map and a light post pass. |
| `engine/citymap.js`, `engine/mapcodec.js`, `engine/geo.js` | Binary map format, loading, and spatial queries such as `blocked()` and `nearestRoad()`. |
| `engine/citygen.js`, `engine/buildings.js` | Turn map data into chunked geometry. |
| `engine/world.js`, `engine/worldhost.js`, `engine/world-worker.js` | Build chunks in a worker, nearest first. |
| `engine/assets.js`, `engine/pack.js`, `engine/manifest.js` | Load pre-baked assets through a small background queue. |
| `engine/actors.js`, `engine/crowd.js` | Animated characters, the nearby crowd, umbrellas and knock-downs. |
| `engine/fleet.js`, `engine/cockpit.js` | Vehicles, the driver's seat, instruments and mirrors. |
| `engine/camera.js` | Chase and walking cameras, body roll, impact shake. |
| `engine/atmosphere.js`, `engine/scenery.js` | Clock, lighting, weather, signs and traffic signals. |
| `engine/features.js` | GPS, waypoints, the repair garage and the EV picker. |
| `engine/quality.js` | Per-tier budgets and fast resolution scaling. |
| `passport.js` | Destination picker, city stamps and per-city discovery records. |
| `pedestrians.js` | Sidewalk crowd routing, recycling and visibility. |
| `preferences.js`, `settings*.js` | Saved preferences and the settings panel. |
| `driving-view.js` | Canvas minimap and driving display with roads, actors and the active route. |
| `route-planner.js` | Directed road graph and route search that honours OSM `oneway` tags. |
| `driving.js` | Fixed-step bicycle model and swept-box collision, in metres. |
| `player-car.js` | Adapter between `driving.js` and map units; builds the per-city collision world. |
| `traffic.js`, `lanes.js`, `traffic-core.js` | Directed lane following, signals, crossings and yielding. Ambient budgets (cars / walkers / signal heads): high 45 / 24 / 40, balanced 28 / 16 / 24, mobile 16 / 10 / 12. Auto selects mobile on coarse pointers and high otherwise. |
| `encounters.js`, `conversation*.js`, `npc-voice.js`, `npc-brain.js` | Proximity, dialogue, speech and optional local inference. |
| `audio.js` | WebAudio synthesis and licensed clips, one context, bounded voices. |
| `gamepad.js` | DOM-free W3C standard gamepad state machine, covered by the unit tests. |
| `app.js` | Checks for updates, applies them at the title screen and pauses the game in the background. |
| `sw.js` | Service worker shell and asset cache. Bump `VERSION` when shipped files change. |
| `style.css` | HUD, overlays, responsive and touch layout. |

Put new features in their own module under `dist/engine/` and call them from `engine/game.js`. `dist/` is shipped as-is, so the service worker version must be bumped whenever a cached file changes.

### Game updates

When online, the game checks for a new release at launch, every five minutes while visible, and on returning to the game or reconnecting if at least a minute has passed since the last check. The title screen reloads automatically when a new worker takes control. If you have already started playing, you can finish your session and get the update next launch, or choose **Pause → Reload now** to return to the title screen. Saved progress and settings stay on the device.

The service worker asks the server to validate page and code requests even when the browser has a recent copy. Cached files provide an offline fallback, but a complete offline game still depends on which maps and assets have loaded.

## Free roam

Choose **Start on foot** and walk toward the person ahead. They greet you when you get close. Press **T** or tap their name to talk. Use the topic buttons for immediate replies and **Walk away** or **Esc** to leave. Speech follows the sound switch and master level. Kokoro voices are streamed as small, pre-rendered MP3s. Subtitles work without audio.

**Quick chat** is ready when the conversation opens. A small in-game classifier matches words, word pairs and letter sequences to example questions. Try asking a local their name, what they do for fun or where to get coffee. The resident answers from their recorded lines. Questions outside the supported topics can get a fallback reply.

**Open-ended AI** generates new answers on this device. The first use downloads roughly 116 MB for chat, including a pinned four-bit [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) and a WebAssembly runtime. With sound on, another 116 MB loads the same Kokoro speech model to read new replies in a worker. You can keep typing questions and hear quick replies during the download. Opt in each session to start these models. If you started with sound off, you can keep chatting by text after unmuting. Choose **AI voice** to download speech for generated replies. The browser caches weights when storage allows. Inference runs on your device and uses the current conversation's last exchange. Closing a conversation clears its history. Small models can repeat themselves or invent details. For directions use the map.

Walk up to a civilian car and press **E** or tap **DRIVE**. Step out the same way. You can switch among compacts, pickups, cargo vans, sports coupes and the four EVs. Use **V** for a driver's view. Repair or respray for free. There are no jobs, timers, fares or police chases.

Open **M** and switch to **Street map** to drop a waypoint. Clear it by selecting the pin or **Clear waypoint**. **G** cycles through landmarks. Older discovery and clock data carry over. Retired job and wallet saves are left untouched.

## Run locally

ES modules need an HTTP origin; opening `dist/index.html` from the filesystem will not work. WebGL 2 is required.

```sh
npx serve dist
# or
python3 -m http.server 8000 -d dist
```

Then open the printed URL (for example <http://localhost:3000> or <http://localhost:8000>). Append `?lights=off` to disable night street lighting when comparing performance.

### Rebuild baked assets

The game loads pre-baked files from `dist/assets/pack/`. They are checked in, so playing and testing need no build. Rebuild them after changing a map, a model in `sources/` or a generator in `scripts/bake/`:

```sh
npm ci --prefix scripts/bake
node scripts/bake/bake.mjs            # everything
node scripts/bake/bake.mjs maps       # or one of maps, textures, authored, vehicles, characters
```

Maps are stored losslessly in tenths of a map unit and split in two: buildings near the spawn point load first and the rest follow. The original map scripts stay in `dist/assets/` as a fallback.

### Regenerate the Boston map

The game ships with the generated [Boston map](dist/assets/boston-map.js).

To rebuild the source map, use Python 3.9+, Shapely 2 with GEOS 3.10+ and curl. Run these commands from the project root in a Python environment with Shapely installed.

```sh
python3 scripts/prepare-opencities.py --fetch
node scripts/bake/bake.mjs maps
node --test tests/passport.test.mjs tests/boston-routes.test.mjs tests/free-roam.test.mjs tests/conversation.test.mjs
```

The importer pins the OpenCities revision and fetches current street geometry from Overpass. Omit `--fetch` to reuse the inputs in `data/opencities/boston/`. Street IDs can change when roads are remapped. Check the [source record](dist/assets/boston-map-source.json), the tour approaches and the activity routes before shipping a refresh.

## Tests

```sh
node --test tests/*.mjs
```

Run the suite with Node.js 22. It uses Node’s built-in test runner without an install step. Coverage includes driving and collisions, traffic, pedestrians, controller input, encounters, conversations and speech, audio and radio, weather and the sky, photo mode, settings, baked assets and world streaming.

[CI](.github/workflows/ci.yml) syntax-checks the shipped modules and test files before running the unit suite on pull requests and pushes to `main`.

## Roadmap

The current focus is free exploration, responsive controls and conversations. Use the roadmap for the remaining work and acceptance criteria.

The full, honest list with acceptance criteria lives in [ROADMAP.md](ROADMAP.md) and as GitHub issues labelled [`roadmap`](https://github.com/Sdefendre/spindle-city/issues?q=is%3Aissue+label%3Aroadmap). Issues marked `good first issue` are genuinely small and self-contained.

## Credits and attribution

Full details, including per-file sources, are in [CREDITS.md](CREDITS.md), `dist/assets/visual-sources.json` and the license files next to each asset.

| Asset or data | Source | License |
| --- | --- | --- |
| Map geometry, roads, buildings, water, parks | © OpenStreetMap contributors | ODbL 1.0 |
| Boston scene and elevation | [OpenCities and its data contributors](CREDITS.md#map-data) | ODbL 1.0 |
| Brick, asphalt, concrete and sidewalk textures | Poly Haven | CC0 |
| EV exterior models | [Sketchfab community artists](dist/assets/models/ev/CREDITS.txt) | CC BY 4.0 |
| Cockpit | Original geometry | MIT |
| Player and pedestrian characters | MakeHuman-derived assets, exported with Ara 3D Gen | CC0 |
| Character animation | CMU Graphics Lab Motion Capture Database | Free to use with acknowledgement |
| earcut | Mapbox | ISC |
| Three.js r180 (asset baking only) | three.js authors | MIT |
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

The first two scripts use Cycles for storefront and foliage textures.
For vehicles, supply the credited source GLBs named by their Sketchfab UID in
the originals folder. The converter exports scaled, simplified meshes to
`sources/models/ev/`. Run `node scripts/bake/bake.mjs` afterwards. You can drive while the selected exterior streams in. The loaded mesh replaces a temporary body without moving the car.
See [vehicle sources and changes](dist/assets/models/ev/CREDITS.txt).
