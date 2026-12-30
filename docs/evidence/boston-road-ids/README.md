# Delta-encode Boston road identifiers for Pages

The compact Pages asset encodes road identifier differences in the existing five-bit alphabet, with a separate list of split suffixes. It restores the original ID strings in place and leaves unsupported IDs literal. All 2,858 IDs, including five split IDs, and the complete decoded map matched the original field and feature order.

| Build measurement | Main | Candidate |
| --- | ---: | ---: |
| Boston staged map gzip | 242,617 bytes | 237,253 bytes |
| Boston map Brotli | 217,656 bytes | 215,878 bytes |
| Plain emitted Boston script | 658,891 bytes | 641,253 bytes |
| Staged game gzip | 344,398 bytes | 344,398 bytes |

The game bundle and the Fall River and New Bedford map assets matched byte for byte. The Boston map has a new content hash. The cold Node decode check showed roughly 1 ms extra decoder work, with overlapping sample ranges.

## Boston startup and speech

The staged Pages runs used fresh profiles and 50 ms added latency. At 1.5 Mbps, four samples per stage and viewport combined baseline, candidate, candidate, baseline order with its reverse. At 10 Mbps, two samples per stage and viewport used the initial order. Each cell gives the before and after medians. The first greeting combines source start with the decoded onset. Touch used Chromium emulation on the same Mac.

| Simulated link and input | Controls-ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1123.5 → 1093.5 ms | 1478.0 → 1429.0 ms | 1985.5 → 1924.0 ms |
| 10 Mbps, emulated touch | 1010.0 → 999.0 ms | 1272.0 → 1254.0 ms | 1790.5 → 1764.5 ms |
| 1.5 Mbps, desktop | 3880.0 → 3845.0 ms | 4187.5 → 4158.5 ms | 4700.5 → 4671.5 ms |
| 1.5 Mbps, emulated touch | 3794.0 → 3764.0 ms | 4037.5 → 4005.0 ms | 4565.0 → 4533.5 ms |

The HTTP-cache-cleared repeat visits loaded the new Boston map and the game bundle from Cache Storage with zero network transfer for those files. Controls were ready in 0.428 s on desktop and 0.349 s with emulated touch on that run. Fresh candidate desktop typed answers became audible 161–164 ms after submission. The test sampled the Web Audio graph with a silent sink and kept both optional model downloads off.

## Navigation and rendering

The packaged game matched all seven Boston landmark previews on both viewports. Auto drive toward Faneuil Hall showed the routing cue and stopped on brake input. The Storrow Drive shortcut used string ID `828869387`; all 67 ordered forward segments and zero reverse segments matched. A separate forced 404 for the compact map loaded the original raw Boston map and passed the same navigation checks. [Boston route and highway shortcut clip](route.webm)

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.2 | 59.2 | 16.8 ms | 45 |
| Emulated touch | 59.9 | 59.9 | 16.8 ms | 45 |

High rainy night used 900 m view distance, shadows, postprocessing and 45 detailed cars. Both input tests drove, exited and re-entered the truck. Standard and High desktop roam tests measured 16.7–16.8 ms forward-driving p95 with zero page or asset errors. Six uncapped High chase runs per build averaged 249.9 → 250.3 FPS, with median-of-run p95 at 4.60 → 4.60 ms. Baseline-only repeats ranged from 242.8 to 256.6 FPS.
