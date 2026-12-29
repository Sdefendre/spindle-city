# Build only the façade resources the city uses

Boston's OpenCities batches use their own façades alongside the shared stone, glass and roofing. They now skip the separate brick, granite, trim, lettering and siding resources created for the other city builder.

| Boston browser measurement | Main | Candidate |
| --- | ---: | ---: |
| Material setup CPU, desktop median | 6.4 ms | 1.6 ms |
| Material setup CPU, emulated touch median | 6.6 ms | 1.8 ms |
| Canvas rectangle operations during setup | 15,515 | 4,217 |
| Brick image requests after scenery started | 2 | 0 |
| Decoded bytes from the two JPEG responses | 1,649,930 | 0 |

The setup measurement used fresh Chrome contexts in alternating and reversed order, with four samples per build and input. The request check used the staged Pages bundle, clicked the normal Start driving control and waited for the used street and building textures.

Across Boston, Fall River and New Bedford, all 3,689 building batches matched in order, material, vertex count and shadow flags. The material check compared the maps and canvas texture pixels each batch uses. Both other cities still requested both brick images. The [driving clip](drive.webm) shows Boston's rainy night cockpit and chase views.

In four cold Boston drive starts throttled to 3 Mbps with 50 ms of latency, five shared materials finished transferring in 44.353–44.369 s with the change and 50.893–50.947 s on main. Controls were already ready at about 2.2 s. The timing covers the background transfers while the game is playable.
