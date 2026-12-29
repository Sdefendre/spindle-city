# Build city bounds with fewer vertex reads

The static building batches now collect their position extrema while writing triangle normals. One pass over the packed Float32 positions then finds the distance to the farthest vertex from the same bounding-box midpoint Three.js uses.

| City and input | Normals and bounds, main to candidate | Whole architecture build, main to candidate |
| --- | ---: | ---: |
| Boston desktop | 12.7 → 6.2 ms | 120.3 → 115.4 ms |
| Boston emulated touch | 12.5 → 5.9 ms | 116.3 → 108.9 ms |
| Fall River desktop | 91.3 → 37.9 ms | 640.5 → 575.2 ms |
| New Bedford desktop | 37.0 → 15.5 ms | 244.2 → 221.0 ms |

Each median uses three navigations per build in an interleaved trial that also tested independent scalar bounds. All variants used the same Chrome and Metal renderer on one Mac. The independent scalar pass helped, and the fused pass saved more in both larger cities.

The release code reproduced the original center and radius of all 3,689 building batches across the three cities. Position, normal, color and UV buffers matched across all 15,586,878 vertices. The [driving clip](drive.webm) shows the High-render Boston cockpit and chase views on rainy streets with traffic.
