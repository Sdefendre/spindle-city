# Faster, recoverable startup

The Pages build carries the full loading-screen styles in its HTML and discovers the game bundle early. The 3D entry defers the legacy 2D overview and open-path drawing data until a caller uses them. Roads, routing and 3D content use the same map data.

Boston’s welcome appears while the map is still loading. The loading surface stays solid through initialization and softens into the city after a successful first render. Walk and Drive become available after that render.

The local gzip-5 comparison for HTML and its three first-screen CSS files measured 21,319 bytes on main and 21,391 in the combined response.

## Paired Boston startup

Chromium used fresh contexts, full game rendering, a 50 ms simulated round trip and alternating build order. The 1.5 Mbps comparison has four runs per build and input. The 10 Mbps comparison has two.

| Input and link | First contentful paint | Controls ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: | ---: |
| Desktop, 1.5 Mbps | 376 → 218 ms | 3898.5 → 3850.5 ms | 4282.5 → 4214 ms | 4795 → 4744 ms |
| Desktop, 10 Mbps | 186 → 104 ms | 1114 → 1110.5 ms | 1496 → 1490 ms | 2001 → 2005 ms |
| Emulated touch, 1.5 Mbps | 372 → 222 ms | 3787.5 → 3752 ms | 4081 → 4082.5 ms | 4776.5 → 4623.5 ms |
| Emulated touch, 10 Mbps | 184 → 106 ms | 1009.5 → 998.5 ms | 1318.5 → 1344.5 ms | 1992.5 → 1866 ms |

The loaded Boston scene reached the walk proof with 9,838 Path2D constructions on main and 6,980 on the candidate in the desktop run. The legacy overview had identical pixel hashes when requested on desktop and emulated touch.

## Loading failures and recovery

In desktop and emulated touch checks, an intentionally retired bundle used the unpacked modules. A captured older Pages shell also started using the current raw entry. With both bundle and raw entry unavailable, the shell showed Retry, then started Boston when the route recovered. A raw shell could also display an error when its startup module was absent.

A missing city map, unavailable WebGL 2 and a failed first draw each showed a specific message with retry. The service-worker test covers a temporary 503 using an existing shell, along with an empty cache and ordinary 404 behavior.

[Startup recording](startup.mp4) · [Retry state](retry.png)

## Fresh and repeat play

| Boston input | Build | Visit | Controls | Walking | First audible greeting | Typed reply |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Desktop | Main | Fresh | 1486 ms | 3078 ms | 3787 ms | 67 ms |
| Desktop | Main | Repeat | 1067 ms | 2814 ms | 3328 ms | 61 ms |
| Desktop | Candidate | Fresh | 1072 ms | 2718 ms | 3346 ms | 65 ms |
| Desktop | Candidate | Repeat | 940 ms | 2500 ms | 3227 ms | 76 ms |
| Emulated touch | Main | Fresh | 2968 ms | 9925 ms | 15078 ms | 66 ms |
| Emulated touch | Main | Repeat | 3465 ms | 11637 ms | 13222 ms | 74 ms |
| Emulated touch | Candidate | Fresh | 798 ms | 1957 ms | 2810 ms | 64 ms |
| Emulated touch | Candidate | Repeat | 1035 ms | 2750 ms | 3567 ms | 77 ms |

Standard forward-drive p95 over the four warm samples was 16.7, 16.7, 16.8, 16.8 ms in main, candidate, candidate, main order.

| High, rainy night | Build | Forward FPS | Forward p95 | Moving traffic |
| --- | --- | ---: | ---: | ---: |
| Desktop | Main | 54.9 | 16.8 ms | 45 |
| Desktop | Candidate | 58.7 | 16.8 ms | 45 |
| Emulated touch | Main | 58 | 16.8 ms | 45 |
| Emulated touch | Candidate | 58.9 | 16.8 ms | 45 |

Quick chat used the existing recorded greeting and reply with both optional downloads off. Touch tests used Chromium emulation.
