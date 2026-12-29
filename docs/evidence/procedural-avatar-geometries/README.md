# Share procedural avatar sphere geometry

The procedural player and walkers reuse two unit sphere geometries, one per detail tier. The meshes retain their own scales, transforms and materials. The streamed character models still take over when they are ready.

| Boston High startup measurement | Main | Shared spheres |
| --- | ---: | ---: |
| Build 25 procedural characters, desktop median | 20.4 ms | 10.6 ms |
| Build 25 procedural characters, emulated touch median | 20.8 ms | 10.8 ms |
| Distinct sphere geometries for 770 sphere meshes | 770 | 2 |
| Sphere index and attribute arrays | 4,080,416 bytes | 22,672 bytes |
| First-draw sphere uploads, desktop | 1,305,248 bytes | 22,672 bytes |
| First-draw sphere uploads, emulated touch | 1,162,688 bytes | 22,672 bytes |

The construction benchmark sampled the real Boston title scene using fresh Chromium contexts in baseline, candidate, candidate, baseline order, then reversed. The separate upload probe traced WebGL buffer uploads for the sphere arrays in those same characters. Touch used device emulation on the same Mac. Eight captured poses from 72 animation steps reproduced every pixel and world matrix in a fixed scene with the detailed procedural player and four walker variants.

The staged desktop build was ready in 1.127–1.129 s at 10 Mbps versus 1.135–1.136 s on main. At 1.5 Mbps it took 3.909–3.911 s versus 3.925–3.930 s on main. The [Boston walk clip](walk.webm) shows the full renderer, wet streets, pedestrian umbrellas and moving traffic after the detailed walkers loaded.
