# Engine rewrite

This change replaces the Three.js engine with a small WebGL 2 engine written for Spindle City. The goal was a faster start and cheaper frames with the same game on top.

## Results

Fall River, cold start, service workers blocked, headless Chrome with SwiftShader software WebGL. Rewrite figures are the median of three runs. Every run is in [runs.json](runs.json).

| Metric | Desktop: baseline | Desktop: original, same machine | Desktop: rewrite | Mobile: baseline | Mobile: original, same machine | Mobile: rewrite |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Time to ready | 10.8 s | 15.4 s | **1.4 s** | 5.6 s | 9.0 s | **1.3 s** |
| First contentful paint | 760 ms | 772 ms | 788 ms | 668 ms | 660 ms | 708 ms |
| Median frame time | 758 ms | 8,466 ms | **117 ms** | 633 ms | 3,467 ms | **50 ms** |
| p95 frame time | 4,051 ms | 10,850 ms | **210 ms** | 1,192 ms | 7,888 ms | **150 ms** |
| Startup download | 3.47 MB | 3.65 MB | **0.41 MB** | 3.47 MB | 3.65 MB | **0.41 MB** |
| Startup JavaScript | 613 KB | 629 KB | **150 KB** | 613 KB | 629 KB | **150 KB** |
| Startup requests | 20 | 20 | **6** | 20 | 20 | **6** |

- **Baseline** is the set of figures supplied with the task for the live site on Jan 2, 2027. It was measured on a different machine.
- **Original, same machine** is one run per viewport of the live site (deployed from `12ac24f`) on the machine used for the rewrite. An earlier desktop run with a strict 4-second window caught no complete frame, so sampling continued until 5 frames on desktop and 8 on mobile. Treat those frame times as rough.
- **Rewrite** was served locally from a staged Pages build with gzip. Local serving flatters startup slightly, so the next table compares both builds on equal terms.

### Same server and network

| Time to ready | Original | Rewrite |
| --- | ---: | ---: |
| Fall River desktop, unthrottled | 11.2 s | 1.4 s |
| Fall River mobile, unthrottled | 7.8 s | 1.3 s |
| Fall River desktop, 10 Mbps and 50 ms latency | 15.2 s | 1.8 s |
| Fall River mobile, 10 Mbps and 50 ms latency | 9.2 s | 1.3 s |
| Boston desktop, unthrottled | 7.3 s (3.62 MB) | 1.3 s (0.47 MB) |
| New Bedford desktop, unthrottled | 7.8 s (3.57 MB) | 1.3 s (0.38 MB) |

Throttled figures average two runs. The other original figures and the Boston and New Bedford figures are single runs.

### How much comes from lower resolution

On software renderers the Auto preset lowers the internal resolution and takes a cheaper rendering path. These runs separate the two effects.

| Rewrite configuration | Internal size | Median frame | p95 frame |
| --- | --- | ---: | ---: |
| Desktop, default | 768×480 | 117 ms | 210 ms |
| Desktop, `?fixedres` | 1280×800 | 167 ms | 232 ms |
| Desktop, hardware path forced (`?fullfx&fixedres`), one run | 1280×800 | 517 ms | 1,500 ms |
| Mobile, default | 340×736 | 50 ms | 150 ms |
| Mobile, `?fixedres` | 390×844 | 67 ms | 150 ms |

### Other measurements

- The six startup requests are the page, `app.js`, the game bundle (127 KB), the world worker (21 KB), the core map (119 KB) and low-resolution textures (124 KB).
- Another 2.2 MB of models, distant buildings and voice clips arrives in the background after the first frame, plus 6.6 MB of unchanged sound effects once play starts. Total: 9.2 MB.
- The default desktop driving view averages about 81 draw calls per frame, including shadow and mirror refreshes.
- First contentful paint did not improve.
- Main-thread stalls remain on SwiftShader. Long tasks of 200–650 ms were recorded while the WebGL canvas was created and when the cabin shaders were first used. In a CPU profile of the first four seconds of driving, simulation and scene setup code accounted for well under 100 ms in total.

## Method

`scripts/benchmark-swiftshader.cjs` launches Chrome through Playwright with `--use-gl=angle --use-angle=swiftshader --enable-webgl --ignore-gpu-blocklist`, a fresh profile and service workers blocked. It records the time and transferred bytes until `#game[data-ready="true"]`, clicks Start driving, holds `KeyW` and `ArrowUp`, waits 1.5 s and samples `requestAnimationFrame` intervals for 4 s. Desktop is 1280×800 and mobile is 390×844 without touch emulation.

Machine: 4-core Linux VM, Chrome 159, Playwright 1.66. To repeat:

```sh
stage=$(mktemp -d) && cp -R dist/. "$stage/"
npm ci --prefix scripts/release --ignore-scripts
node scripts/release/pack.mjs "$stage"
node scripts/serve.mjs "$stage" 8080 &
node scripts/benchmark-swiftshader.cjs http://127.0.0.1:8080/
```

## Screenshots

Both builds were captured on the same machine at the Fall River spawn, just after choosing Start driving. Mobile captures use touch emulation. The original had 15 s to settle and the rewrite 6 s.

| View | Before | After |
| --- | --- | --- |
| Desktop | ![](before/desktop.png) | ![](after/desktop.png) |
| Mobile | ![](before/mobile.png) | ![](after/mobile.png) |
| Desktop title | ![](before/desktop-start.png) | ![](after/desktop-start.png) |
| Mobile title | ![](before/mobile-start.png) | ![](after/mobile-start.png) |

The default desktop capture is rendered at 60% resolution because of the software renderer. [Full resolution](after/desktop-full-resolution.png) and the [hardware path](after/desktop-gpu-path.png) show the same view with sharper settings. [Driving clip](after/drive.mp4).

## What is new and what carries over

New, in `dist/engine/`: the renderer and shaders, map format and geography queries, city generation in a worker, asset loading, character animation, vehicle and cockpit rendering, cameras, controls, the main loop and the GPS, garage and EV picker.

Carried over at their original paths in `dist/`, unchanged or lightly adapted: driving physics, vehicle classes, route planning, traffic and pedestrian simulation, encounters, dialogue, voice, optional on-device AI, audio and radio, gamepad handling, settings, the minimap, photo mode, the HUD markup and styles, and startup recovery. These hold the tuned handling, the recorded lines and the saved-data formats. They are about half of the shipped source by size.

The cockpit interiors and Fall River waterfront landmarks are baked from their original generators, which now live in `scripts/bake/authored/` and run only offline.

## Why it is faster

- Only the code, the buildings within about 930 m of the spawn and 256 px textures load before the first frame. Roads for the whole city are included so routing works at once.
- Assets are converted offline into compact gzip packs. The player model drops from 1.6 MB to 200 KB and from 59,000 to 8,900 triangles. Each character and vehicle is one draw call.
- Windows and trim are painted into a shared 24-layer texture array, so a wall is one or two quads.
- The city is built in 240 m chunks on a worker thread, nearest first, and uploaded a little at a time.
- Trees, lamps, street furniture and traffic are instanced. Distant trees, cars and people switch to simpler meshes.
- The cabin is drawn first and ground layers claim pixels in the stencil buffer, so hidden pixels are not shaded.
- The sun shadow map is cached and moves in whole texels. Cars and people use soft contact shadows.
- Night lighting and wet roads compile into separate shader variants only when needed.

## Cut or simplified

- **Post-processing:** contact ambient occlusion, lens distortion, chromatic aberration, sharpening, HDR output and automatic eye adaptation are gone. A vignette, light grading, multisampling and night bloom remain.
- **Materials:** normal and roughness maps and HDR environment reflections are replaced by colour textures and an approximate sky reflection.
- **Buildings:** modelled window frames, sills and the Poly Haven façade pieces are now flat textures. Storefront interiors have no parallax, and walls have no weathering. Landmarks keep their shape with less detail.
- **Street:** scanned trees and lamps are replaced by simple generated models. Drain grates and manhole covers are gone, and stop signs have a bar in place of lettering.
- **Lighting and shadows:** the largest shadow map is 2048 px (was 4096). Cars and people cast soft blobs. Streetlights use a coarse top-down light map, and headlight bounce and haze are gone.
- **Weather:** screen-space reflections on wet roads are a simple sheen. Rain has no gusts, does not react to driving speed and leaves no droplets on the windscreen. Walkers no longer raise an arm to hold their umbrellas.
- **Characters:** skeletons drop from 55–69 bones to 22, so fingers are rigid. Beards and fine skin details are painted onto the face. Breathing and shoulder motion while talking are gone; head nods and lip movement remain.
- **Knock-downs:** the cannon-es ragdoll is replaced by one rigid body that is thrown and tips over.
- **Vehicles:** EVs are drawn with 11,500–14,000 triangles (sources have 20,000–42,000 before the wheels are copied). Traffic keeps about 30% of its triangles, with a simpler version beyond 70 m.
- **Cockpit:** surface textures are replaced by flat colours, apart from a simple wood grain. Mirrors refresh less often (150 ms on High, was 100 ms) and instruments are drawn at 75% resolution.
- **Camera:** spring-based shake is a simpler decaying wobble without the impact zoom and pull.
- **Software renderers only:** lower resolution, shorter draw distance, no power lines, no post-processing and a mirror that updates once a second.
- **Unused code:** the legacy 2D prototype (`game.js`) and the disconnected police module (`wanted.js`) were removed. `wanted-core.js` stays because its tests still use it.

## Differences from the original

- The overall image is flatter and less hazy, and lighting and colours only approximate the original.
- Simple stand-in models appear for a moment until detailed ones arrive. Pressing Start immediately can show a bare cabin briefly.
- Jumping far from the spawn before the outer map arrives shows empty lots for a moment. If that download keeps failing, distant buildings stay missing.
- Each resident now keeps one look for the visit. The original handed out whichever model was free, so the same person may look different.
- Individual trees, awnings, shop names and window layouts can differ from their old positions.
- After a lost graphics context the page reloads. The original recovered in place.
- Turning post-processing off on desktop also turns off anti-aliasing.
- The Auto preset lowers resolution within about half a second under heavy load.

## Tests

Of the 51 original test files, 19 are unchanged and 16 were adapted to the new engine. Sixteen that only exercised removed Three.js code or cut effects were deleted, and four new files cover the engine, world streaming, cameras and characters. 376 tests pass.

## Not verified

Real GPUs, physical phones, Safari, Firefox and physical gamepads. The optional on-device AI models were not run in the browser; their code is unchanged.
