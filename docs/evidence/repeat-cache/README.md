# Cache the compact Boston map before the first repeat visit

The first uncontrolled Boston page already downloads the compact map. Once the service worker claims that page and map preparation finishes, it copies the exact hashed map from the browser's HTTP cache into the versioned shell cache. The copy is cache-only and can finish in the background. The normal path for a missing immutable file can reuse stale HTTP cache bytes under the same content hash.

## First repeat visit

The staged Chrome tests kept the browser context across the cold visit and two reloads. A local server gave hashed responses an immediately expired HTTP cache policy and added 1.35 seconds to actual compact-map requests. Server request logs counted transfers separately from Resource Timing because a service-worker response can report zero transfer bytes even when the worker used the network.

| Trial | Cold controls | First repeat controls | Compact map already in shell |
| --- | ---: | ---: | --- |
| Main | 2,010–2,011 ms | 1,922–1,929 ms | No |
| Reuse HTTP cache only | 2,001–2,013 ms | 532–534 ms | No |
| Promote map and reuse HTTP cache | 1,992–1,996 ms | 535–538 ms | Yes |

Main made two compact-map requests per profile. Both candidates made one. Repeating the fixture after clearing only the HTTP cache separated the two changes. The HTTP-only variant fetched the map again and reached controls in 1,959–1,965 ms. The promoted map survived in the shell cache and reached controls in 579–583 ms. The fresh HTTP-cache control at the host's 600-second max age reached first-repeat controls in 545–551 ms on main and 548–556 ms on the combined candidate.

Versioned shell and asset stores retain their existing installation, activation and update behavior. The promotion only accepts the exact generated Boston filename. When the HTTP cache cannot supply it, the normal game request remains available. Unhashed files continue to revalidate.

## Startup, dialogue and driving

`START_TALK=1 node scripts/benchmark-start.cjs http://127.0.0.1:8793/ http://127.0.0.1:8794/` compared the staged Pages builds in ABBA order. The slower pair used `START_MBPS=1.5`. Both used 50 ms simulated latency.

| Metric | Main | Candidate |
| --- | ---: | ---: |
| Controls at 10 Mbps | 1,226–1,229 ms | 1,221–1,234 ms |
| Walking at 10 Mbps | 1,565–1,569 ms | 1,555–1,561 ms |
| First voiced greeting at 10 Mbps | 2,028–2,029 ms | 2,015–2,036 ms |
| Controls at 1.5 Mbps | 4,140–4,164 ms | 4,162–4,172 ms |
| Walking at 1.5 Mbps | 4,464–4,490 ms | 4,467–4,504 ms |
| First voiced greeting at 1.5 Mbps | 4,930–4,962 ms | 4,945–4,974 ms |

On desktop and touch the candidate played Avery's greeting within 2 ms of the Talk prompt and the spoken answer to a typed question in 12–17 ms. Both optional models stayed unloaded. Cached desktop controls were ready in 536–538 ms on the fresh locally hosted pair.

The paired slow-map fixture also walked up to Avery on the first repeat. The player was walkable in 2.58–2.62 seconds on main and 1.25–1.30 seconds on the candidate. The first non-silent greeting went from 3.10–3.13 seconds to about 1.75 seconds. Both versions played the spoken reply to the typed question.

The repeated staged roam tests used High graphics, a 900 m view distance, shadows and post-processing. Driving p95 stayed between 16.7 and 16.8 ms across both builds. The night checks counted 45 moving cars in every desktop and touch sample. The screenshots show the same dialogue beside Avery. The clip shows the candidate's first repeat starting on foot against the delayed map server.
