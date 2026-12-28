# Detach procedural NPC parts after detailed rigs load

NPCs begin with procedural meshes. After the detailed model, animation mixer and hand references are ready, the detailed rig replaces those meshes under the same character root. Removing the hidden procedural hierarchy keeps Three.js from walking it during later world-matrix updates.

The rainy Boston scene used seven detailed walker slots on desktop and four with touch emulation. The change removed 483 attached procedural nodes on desktop and 276 on emulated touch. Each viewport still showed its detailed walkers and three open umbrellas in the sampled scene.

| Median CPU time for 600 scene matrix updates | Procedural nodes still attached | Procedural nodes detached |
| --- | ---: | ---: |
| Desktop Chrome | 166.25 ms | 152.50 ms |
| Emulated touch | 161.90 ms | 152.55 ms |

Four batches per condition alternated in the same frozen scene. Canvas pixels and visible hand matrices matched exactly with the procedural nodes attached and detached. The 7.5-second walks averaged 60 FPS, with driving traffic, High graphics, 900 m draw distance, shadows and post-processing. Desktop scene matrix time was 371.9–420.5 ms on main and 318.8 ms on the final candidate. The touch pair measured 462.2 ms and 332.1 ms. The desktop and touch screenshots and [walk clip](walk.webm) show the same rainy sidewalk.

With the NPC model downloads paused, Avery still greeted the player and answered a typed question using the local recordings. Releasing the downloads brought the detailed rigs into the open conversation with the umbrellas still visible. A separate run failed the NPC model requests and verified the same voiced exchange while the procedural NPCs and umbrellas stayed visible.

The Pages startup comparison exercised walking and the first greeting at 10 Mbps and 1.5 Mbps. Cold and service-worker repeat visits heard the typed reply without downloading an optional model. Four separate warm roam samples held 16.7–16.8 ms driving p95. The browser tests used Chrome with Metal on one Mac. Physical phones and Safari were outside the test.

The earlier curb tiling experiment reduced submitted triangles but did not improve GPU times reliably. Its three tile-size variants were discarded.
