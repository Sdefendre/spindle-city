# Filter distant wall batches before casting the chase-camera ray

The third-person camera uses the baked wall spheres to store their padded horizontal bounds in a packed array. Each finite camera segment checks those bounds and passes the remaining meshes to the existing Three.js raycaster in their original order. The latest identical segment still reuses its hit, and the ordinary wall-probe API accepts custom raycasts.

| Recorded and generated camera rays | Main raycast time | Filtered raycast time | Mesh raycast calls |
| --- | ---: | ---: | ---: |
| Boston | 239.4–240.9 ms | 182.1–182.7 ms | 1,682,316 → 9,841 |
| Fall River | 832.8–844.3 ms | 749.9–754.9 ms | 2,957,612 → 9,302 |
| New Bedford | 698.5–718.7 ms | 642.6–644.0 ms | 1,906,092 → 9,196 |

All 7,442 comparisons matched the original hit distances. The replay used real building batches from all three cities, 653 captured camera segments, 5,400 generated short rays and 1,389 queries ending at the original hit distance. Each city also positioned the actual walking camera against a wall and verified that it stopped at the original distance. In Boston, the 218 captured segments alone took 70.8–70.9 ms versus 76.4–76.5 ms. Pair timings used baseline, candidate, candidate, baseline order. Boston's packed bounds took about 0.1 ms to assemble.

The original grid and a version that cached the last selection both held the 60 Hz frame cadence. The grid produced lower frame throughput in the first uncapped comparisons. The packed approach removes cell maps, deduplication and sorting. In the paired uncapped comparison it reached 241.6 FPS in both candidate runs, within the 240.3–244.4 FPS main range.

The screenshots show the moving chase camera on rainy Park Street, at 60 FPS with 45 moving cars on desktop High and 28 on emulated touch Balanced. The candidate exercised the wet-road HDR pass, headlight probes and exposure readbacks.
