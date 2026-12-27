# Release start-menu focus when entering Boston

A button can keep keyboard focus briefly after its menu is hidden. A first W press during that interval went to the hidden Start on foot or Start driving button. The keyboard handler reserved that event for the button. The start actions now release their button focus when hiding the menu, so the first movement key reaches the game.

## Repeat visits and the first movement key

The browser tapped the actual start button and immediately pressed W. The emulated touch viewport was 390 × 844. The targeted repeat run used a service worker-cached startup.

| Check | Main | Candidate |
| --- | --- | --- |
| W target when the walking delay reproduced | Hidden Start on foot button | Page body |
| Walk click to Talk prompt | 6.692 s on the affected run | 0.394–0.618 s in the paired runs |
| Speed after 850 ms of held W on cold and repeat driving starts | 0 mph when W targeted the hidden button | 6 mph with W handled by the game |

An unaffected main walking repeat reached the resident in 0.414 s. The earlier trace captured the player standing at the starting point until a different resident walked into range. It also checked the initial walking corridor before and after parking the car.

The browser checked Avery’s non-silent greeting and the recorded reply to a typed question. The screenshots show the actual conversation on desktop and emulated touch. The [walk recording](walk.webm) shows entering Boston on foot, approaching a resident and seeing his reply.

The staged cold startup benchmark used fresh profiles at 50 ms simulated latency. At 10 Mbps, the controls appeared in 1.213–1.215 s on main and 1.218–1.222 s on the candidate. At 1.5 Mbps, the ranges were 4.157–4.159 s and 4.143–4.150 s. The benchmark also exercised walking and a non-silent greeting. Cold and controlled repeat dialogue checks used the existing recordings, including typed replies, with zero optional model requests.

All 45 traffic cars moved on each revision during separate Boston night checks with High graphics, 900 m draw distance, shadows and post-processing. Driving p95 was 16.7–16.8 ms across the repeated warm runs. The browser tests used Chrome with Metal on a Mac and an emulated touch viewport. Physical phones and Safari are unverified.
