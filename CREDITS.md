# Credits and attribution

Spindle City is MIT-licensed (see [LICENSE](LICENSE)). Third-party assets keep their own licenses, listed
here and in the license files next to each asset.

## Directional shadow stabilization

[Overclock.js at `e2c84df5`](https://github.com/Cookiebubba/Overclock.js/tree/e2c84df5) by The engine contributors (MIT).
[`dist/sun-grid.js`](dist/sun-grid.js) adapts `engine/src/render/sun-grid.js` for one
WebGL shadow map. It follows the player in one-texel steps and keeps the map upright
through the sun and moon handoff. The [shipped notice](dist/THIRD_PARTY_NOTICES.txt)
contains the same license.

```text
MIT License

Copyright (c) 2026 The engine contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Map data

**© OpenStreetMap contributors**, available under the [Open Database License (ODbL) 1.0](https://www.openstreetmap.org/copyright).
The attribution is also shown in the game itself. Compact extracts and provenance are in
`dist/assets/city-map.js`, `dist/assets/map-source.json`, `dist/assets/new-bedford-map.js` and
`dist/assets/new-bedford-map-source.json`; `scripts/prepare-map.py` rebuilds them from OSM API XML
extracts. The maps are game approximations, not a navigation tool.

### Boston

The [Boston map database](dist/assets/boston-map.js) is a derivative of [OpenCities Boston](https://github.com/william-wei-zhu/opencities/tree/8361d4a316e2835ee2ced17022f0feace73baf36/places/us/boston) by [william-wei-zhu](https://github.com/william-wei-zhu) and OpenCities contributors and © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). It is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [source record](dist/assets/boston-map-source.json) lists the revision, street snapshot time, bounds and source licenses.

The [importer](scripts/prepare-opencities.py) projects and clips outlines, separates elevated sections, thins tree locations, samples the terrain grid and combines the scene with OpenStreetMap street geometry from Overpass. The game adds its own façade materials, landmark details and road approaches. No OpenCities viewer, soundtrack or remote service runs in the game.

- [City of Boston Planning Department, Buildings with Roof Breaks](https://data.boston.gov/dataset/boston-buildings-with-roof-breaks) supplies roof outlines and heights under the [PDDL](https://opendatacommons.org/licenses/pddl/1-0/).
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) and [USDA NAIP through USGS](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip) supply public domain survey and imagery inputs to OpenCities.
- [Mapzen Terrain Tiles hosted by AWS](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) provide additional terrain sources. See the [OpenCities data credits](https://github.com/william-wei-zhu/opencities/blob/8361d4a316e2835ee2ced17022f0feace73baf36/DATA-LICENSE.md).

## Player vehicle

The four player EVs use [attributed CC BY 4.0 community models](dist/assets/models/ev/CREDITS.txt).
The cockpit, police cars and fallback vehicles retain their original MIT-licensed geometry.

## Civilian traffic and walkers

Mint's [CC0 vehicle library](https://mint.gg/free-realistic-3d-car-models) supplies the models in
`dist/assets/models/traffic/`. The game uses simplified meshes, reduced color textures, fitted
dimensions, paint tinting and brake lighting. Each car is a single rigid mesh including its wheels.

- [Blue hatchback](https://mint.gg/free-3d-models/blue-hatchback-car) and [silver sedan](https://mint.gg/free-3d-models/silver-sedan-car)
- [Blue pickup](https://mint.gg/free-3d-models/blue-pickup-truck) and [single cab pickup](https://mint.gg/free-3d-models/single-cab-pickup-truck)
- [Plumber work van](https://mint.gg/free-3d-models/plumber-work-van) and [compact cargo van](https://mint.gg/free-3d-models/compact-cargo-van)
- [Red sports car](https://mint.gg/free-3d-models/red-sports-car) and [blue sports car](https://mint.gg/free-3d-models/blue-sports-car)

The additional [Casual Walker](https://tevy.dev/models/casual-walker),
[Dog Walker](https://tevy.dev/models/dog-walker), [Road Worker](https://tevy.dev/models/road-worker)
and [Hiker](https://tevy.dev/models/hiker) in `dist/assets/models/npcs/` are by tevy, CC0 1.0.
Version 1 LOD1 meshes were decompressed for the bundled loader with reduced textures and
only the supplied idle and walk clips retained.

## Textures and environment

Brick, asphalt, concrete and sidewalk materials, plus the sunset HDRI used for lighting and
reflections, are from [Poly Haven](https://polyhaven.com/) under **CC0**. Per-asset sources, authors
and files are listed in `dist/assets/visual-sources.json`.

## Characters

The player and the three original rigged pedestrians are derived from [MakeHuman](http://www.makehumancommunity.org)
assets, released under **CC0 1.0** in September 2020 by Data Collection AB, Joel Palmius and Jonas
Hauquier, and exported with Ara 3D Gen.

Walk, run, strafe and related animations are retargeted from the
[CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu) using cgspeed's BVH conversion.
CMU's terms allow use in commercial products but not resale of the data on its own. Acknowledgement:
"The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with
funding from NSF EIA-0196217."

The opening characters also ship as gzip-compressed copies under `dist/assets/models/compact/`.
Their WebP textures use a maximum edge of 1024 pixels. The original rigs and animations are preserved.
Full notices: `dist/assets/models/PLAYER-LICENSE.txt` and `dist/assets/models/npcs/LICENSE.txt`.

## Libraries

- **Three.js r180** and its GLTFLoader, HDRLoader and RGBELoader: MIT. See `dist/vendor/THREE-LICENSE.txt`.
- **cannon-es**: MIT. See `dist/vendor/CANNON-LICENSE.txt`.

## Audio

Audio clips on the deployed site are CC0 or CC BY 3.0. Per-file sources, authors, licenses and changes
are recorded in the deployed `assets/audio/sources.json`. Engine, road, wind and impact sounds are
synthesized at runtime with WebAudio.

In-car radio scores are original to Spindle City, synthesized in [dist/radio.js](dist/radio.js)
under the project's [MIT license](LICENSE). No sampled music or third-party tracks:

- Loom FM: “Night Shuttle” (synthwave)
- Porch 88: “Side Street” (lo-fi)
- Estuary: “Slack Tide” (ambient)

## Landmarks

Landmark buildings and the Braga Bridge are original, reference-inspired geometry built on the mapped
footprints and road geometry. Reference links and the limits of each reconstruction are listed in
`dist/assets/visual-sources.json`. They are interpretations, not surveyed or photogrammetric replicas.

### Terrain

The Fall River and New Bedford grids in `dist/assets/navigation-elevation.json` are sampled from the U.S. Geological Survey [3D Elevation Program](https://www.usgs.gov/3d-elevation-program) via the Elevation Point Query Service (public domain). Values in metres are interpolated for shaded relief and route profiles. The grid describes terrain, not bridge decks or surveyed road grades.

### Waterfront and footsteps

Original effects generated with OpenAI Sound for Spindle City. The stereo waterfront recording was trimmed and crossfaded for looping. Four individual sneaker steps were cut from one performance. All five files were level-adjusted and exported as 24 kHz PCM WAV.

### Electric SUV

The traction motor, regenerative braking and reverse warning loops were generated with OpenAI Sound, trimmed, crossfaded and level-adjusted for 24 kHz mono playback.

### City materials and electric vehicles

The storefront atlas and maple canopy were baked in Blender 4.5 LTS.
The game serves the canopy as lossless WebP, with the baked PNG as a fallback.
To encode it from `dist/assets/materials`, run
`cwebp -lossless -exact -m 6 -metadata all maple.png -o maple.webp`.
Storefront names are fictional.

The four vehicle GLBs are adaptations of community models by 763468712,
Ameer Studio, Abdul.Hannan and The Exceptionist. These assets remain under
CC BY 4.0. See [model links, licenses and changes](dist/assets/models/ev/CREDITS.txt).

### Street assets for Fall River and New Bedford

The following [Poly Haven CC0 assets](https://polyhaven.com/license) are served locally.
The façade pieces follow mapped footprints and approximate regional styles. They are
not scans of these cities. Meshes were simplified with meshoptimizer, with reduced
JPEG color maps and game materials in `dist/assets/models/street/`.

| Original | Artist | Adaptation |
| --- | --- | --- |
| [Modular Factory Facade](https://polyhaven.com/a/modular_factory_facade) | James Ray Cock | Double window frames fitted over mill glazing in mill.glb |
| [Modular Urban Apartments Facade](https://polyhaven.com/a/modular_urban_apartments_facade) | James Ray Cock | Upper windows and shop entries in apartment.glb and entry.glb |
| [Tree Small 02](https://polyhaven.com/a/tree_small_02) | Rico Cilliers | Reduced branch, leaf and trunk meshes with enlarged leaf clusters in tree.glb |
| [Street Lamp 01](https://polyhaven.com/a/street_lamp_01) | Josh Dean | Cast iron lamp with shared day/night emitter in lamp.glb |
| [Water Manhole Cover](https://polyhaven.com/a/water_manhole_cover) | Raunox | Recessed frame and lid in cover.glb |
| [Worn Asphalt](https://polyhaven.com/a/worn_asphalt) | Amal Kumar | Recompressed 1K color map in materials/worn.jpg blended with Asphalt 02 on mapped roads |

## Optional on-device conversations

- [wllama 4.1.0](https://github.com/ngxson/wllama) by Xuan Son Nguyen, MIT. The browser module and WebAssembly binary in `dist/vendor/wllama` come from the npm package. See [license](dist/vendor/wllama/LICENCE).
- [llama.cpp](https://github.com/ggml-org/llama.cpp) by Georgi Gerganov and contributors, MIT, compiled into the WebAssembly runtime. See [license](dist/vendor/wllama/LLAMA-LICENSE).
- The optional [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) model from Hugging Face is Apache-2.0 licensed. The game hosts bartowski's [Q4_K_M GGUF](https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/tree/09816acd5d99df7be770d85ea30822623dab342c) as three parts in `dist/vendor/wllama/smollm2`. The browser only loads them on opt-in.
- The 432 dialogue MP3s under `dist/assets/voices` are original scripts rendered offline with nine synthetic American English [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) voices using [MLX weights](https://huggingface.co/mlx-community/Kokoro-82M-bf16/tree/a71e4d38b236d968966a2002c4c895dbd12b1c3c). Render via `scripts/voices/render.py`.
- Spoken AI answers use the [Kokoro quantized ONNX model and voices](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231), [kokoro-js 1.2.1](https://www.npmjs.com/package/kokoro-js/v/1.2.1), and Transformers.js 3.5.1, under [Apache-2.0](dist/vendor/kokoro/LICENSE). This copy disables remote model loads and resolves tokenizer, model and voice assets locally. The ONNX Runtime WebAssembly and loader from Transformers.js are [MIT licensed](dist/vendor/kokoro/ONNX-LICENSE).
