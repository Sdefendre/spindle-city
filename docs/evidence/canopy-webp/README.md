# Boston canopy download

The maple canopy payload fell from 721,047 to 397,698 bytes, a 44.8% reduction.
The 768 × 768 images decode to the same RGBA bytes, including the RGB
channels under fully transparent pixels. The decoded SHA-256 is
`9f50f48eb2b63625f38dfea3b407341492204558ce1bdc7048938834997399c0`.
A blocked WebP request successfully fell back to the original PNG and
the game drew the trees.

[Desktop before](before/desktop.png) · [Desktop after](after/desktop.png) ·
[Touch before](before/mobile.png) · [Touch after](after/mobile.png)

Screenshots show Boston's Beacon Street from Massachusetts State House,
with High graphics and shadows enabled. Timing runs are separate from the
screenshots and start in the Park Street cockpit. The comparison uses staged
Pages builds on Chromium with Metal. For the canopy-specific runs the server
paced just the tree texture at 187,500 bytes/s, with all other requests served
normally. Each side had two fresh Chromium profiles per input in ABBA order.
The endpoint is the first main-camera draw using the loaded tree texture.

| Median from texture request | Desktop before | Desktop after | Touch before | Touch after |
| --- | ---: | ---: | ---: | ---: |
| Texture response complete | 3,864 ms | 2,148 ms | 3,861 ms | 2,137 ms |
| First draw with texture | 3,883 ms | 2,173 ms | 3,879 ms | 2,159 ms |

The separate 1.5 Mbps startup runs apply 50 ms latency to the page's network.
They reached walking and decoded the first audible greeting on both inputs.

| Startup median | Desktop before | Desktop after | Touch before | Touch after |
| --- | ---: | ---: | ---: | ---: |
| Controls ready | 3,846 ms | 3,820 ms | 3,729 ms | 3,747 ms |
| Walking | 4,279 ms | 4,209 ms | 4,130 ms | 4,117 ms |
| First audible greeting | 4,808 ms | 4,737 ms | 4,753 ms | 4,651 ms |

The [before recording](before/beacon-street.webm) and
[after recording](after/beacon-street.webm) show the view from the startup
screen through arrival on Beacon Street, with the canopy transfer paced
at the same rate as the canopy benchmark.

The standard warm driving benchmark produced p95 frame times of 16.8,
16.8, 16.8 and 16.7 ms in ABBA order. With High graphics, shadows and
post-processing, all 45 detailed traffic cars moved in each rainy night test.

| Rainy night forward drive | Desktop before | Desktop after | Touch before | Touch after |
| --- | ---: | ---: | ---: | ---: |
| FPS | 59.3 | 59.2 | 59.9 | 59.9 |
| p95 frame time | 16.7 ms | 16.7 ms | 16.8 ms | 16.7 ms |

Repeat visits served the compact map from cache. The authored approach
greeting and typed food reply played on fresh and repeat visits with
both optional model downloads off.
