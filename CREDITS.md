# Credits and attribution

Spindle City is MIT-licensed (see [LICENSE](LICENSE)). Third-party assets keep their own licenses, listed
here and in the license files next to each asset.

## Map data

**© OpenStreetMap contributors**, available under the [Open Database License (ODbL) 1.0](https://www.openstreetmap.org/copyright).
The attribution is also shown in the game itself. Compact extracts and provenance are in
`dist/assets/city-map.js`, `dist/assets/map-source.json`, `dist/assets/new-bedford-map.js` and
`dist/assets/new-bedford-map-source.json`; `scripts/prepare-map.py` rebuilds them from OSM API XML
extracts. The maps are game approximations, not a navigation tool.

## Car exterior model

The detailed white electric SUV exterior is based on **"Tesla Model Y 2021"**
(<https://sketchfab.com/3d-models/tesla-model-y-2021-c0a86cac582d4b33aba0fb1b1912d970>) by
**763468712** (<https://sketchfab.com/763468712>), licensed under
[CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Changes: the geometry was simplified,
re-oriented and optimized locally, the wheel pivots were separated, and the materials are re-tuned at
runtime. The original license notice is in `dist/assets/models/tesla-model-y/LICENSE.txt`.

The model is credited under its original title because that is the attribution its license requires.
In the game it is presented neutrally as a white electric SUV. The procedural fallback car, the
cockpit and all other traffic vehicles are original geometry.

"Tesla" and "Model Y" are trademarks of Tesla, Inc. This project is not affiliated with, sponsored by
or endorsed by Tesla, and it includes no official manufacturer CAD data, textures or logos from Tesla.

## Textures and environment

Brick, asphalt, concrete and sidewalk materials, plus the sunset HDRI used for lighting and
reflections, are from [Poly Haven](https://polyhaven.com/) under **CC0**. Per-asset sources, authors
and files are listed in `dist/assets/visual-sources.json`.

## Characters

Player and pedestrian characters are derived from [MakeHuman](http://www.makehumancommunity.org)
assets, released under **CC0 1.0** in September 2020 by Data Collection AB, Joel Palmius and Jonas
Hauquier, and exported with Ara 3D Gen.

Walk, run, strafe and related animations are retargeted from the
[CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu) using cgspeed's BVH conversion.
CMU's terms allow use in commercial products but not resale of the data on its own. Acknowledgement:
"The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with
funding from NSF EIA-0196217."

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
