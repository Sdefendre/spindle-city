# Share capsule and cylinder geometry for procedural avatars

The procedural player and walkers reuse capsule and cylinder shapes with identical dimensions and segment counts. Each mesh keeps its own pose and material. The detailed character rigs still take over when their downloads finish.

| Boston measurement | Main | Shared geometry |
| --- | ---: | ---: |
| Build 25 procedural avatars, desktop median | 11.5 ms | 6.4 ms |
| Build 25 procedural avatars, emulated touch median | 11.8 ms | 6.8 ms |
| Distinct geometries backing 453 capsule and cylinder meshes | 453 | 25 |
| Index and attribute arrays for those geometries | 1,468,800 bytes | 104,864 bytes |
| First-draw WebGL uploads for those geometries, desktop | 478,368 bytes | 104,864 bytes |
| First-draw uploads, emulated touch | 426,240 bytes | 104,864 bytes |

The construction and upload probes used the actual browser title scene. Construction used four fresh profiles per build and input in alternating and reversed order. The Node proof compared the 25 actors' geometry parameters, indices, attributes, group ranges and bounds. Animated world matrices and hand poses matched across eight frames per actor. A fixed WebGL scene also matched all pixels and world matrices at eight sampled poses over 72 animation steps.

The [Boston walk clip](walk.webm) holds character downloads while the player approaches Avery and asks a typed question. The emulated touch check uses the virtual joystick. The scripted reply plays through the browser audio graph. After the downloads resume, the detailed rigs appear with the umbrellas and moving traffic.
