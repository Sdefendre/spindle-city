# Smaller city downloads and a faster first return

The Pages build now uses the compact map format in Fall River and New Bedford. Each decoded map matches its original fields, coordinates and order. The release still serves the original assets for local play and stale compact links. Boston's packed map and the game bundle match the previous publication byte for byte.

| City | Previous map gzip size | Compact map gzip size |
| --- | ---: | ---: |
| Fall River | 602,204 bytes | 308,267 bytes |
| New Bedford | 433,627 bytes | 219,752 bytes |
| Boston | 242,617 bytes | 242,617 bytes |

| Cold staged Pages test at 1.5 Mbps | Main | Compact maps |
| --- | ---: | ---: |
| Fall River, controls ready | 6.562–6.586 s | 4.939–4.954 s |
| Fall River, walking | 6.875–6.891 s | 5.237–5.262 s |
| Fall River, first audible hello | 7.569–7.589 s | 5.949–5.951 s |
| New Bedford, controls ready | 5.219–5.230 s | 4.027–4.029 s |
| New Bedford, walking | 5.478–5.514 s | 4.308–4.323 s |
| New Bedford, first audible hello | 5.955–5.980 s | 4.782–4.805 s |
| Boston, controls ready | 4.047–4.058 s | 4.049–4.055 s |

The cold runs used a fresh Chrome profile and 50 ms simulated latency in baseline, candidate, candidate, baseline order. At 10 Mbps, Fall River reached controls in 1.729–1.732 s versus 1.985–1.996 s on main. New Bedford reached controls in 1.230–1.232 s versus 1.412–1.418 s.

On the first visit, the service worker can now pull the already downloaded game bundle into Cache Storage with a cache-only request. With the renderer bundle served at 1.5 Mbps and the browser's HTTP cache cleared between the cold visit and first repeat, Boston's controls took 2.599 s in both control runs and 0.504–0.506 s with the bundle in Cache Storage. The test preserved Cache Storage and compared the compact-map build with and without bundle seeding. The control needed one extra network bundle request per profile. The candidate fetched the bundle once per profile. Ordinary fresh-cache repeats overlapped at about half a second.

The paired screenshots show the street and quick-chat reply on the staged builds. The audio checks used the existing non-silent recorded greetings and food replies. Neither optional model downloaded.
