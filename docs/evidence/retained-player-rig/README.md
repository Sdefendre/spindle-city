# Boston player detail under cache pressure

The 48-entry asset cache retains the exact packed player rig named by the current Pages build. Completed writes trim the cache in order. A late write for a retired hash uses the ordinary slots. The raw build keeps all 48 slots available to ordinary assets.

The browser loaded the real Boston model, then requested 48 distinct existing game assets with up to three requests in flight. It cleared the browser HTTP cache and reopened Boston. The local origin held subsequent rig responses for 1.6 seconds. Two fresh profiles per build and viewport were measured in ABBA order.

| First textured player draw after cache pressure | Main | Candidate |
| --- | ---: | ---: |
| Desktop | 1,785 ms | 749 ms |
| Emulated touch | 1,777 ms | 611 ms |
| Rig origin requests on every measured revisit | 1 | 0 |
| Total shared asset cache entries at capacity | 48 | 48 |

The browser identified the same 69-bone player rig and 1024 × 1024 uploaded texture in each run. The seeded oldest ordinary entry was Avery’s 12,837-byte hello. The candidate reloaded that clip, and the recorded greeting started within 66 ms of the prompt on both viewports. Typed food replies began within 77 ms after submit.

The captures show the same Boston walk view at the same scheduled time after reloading under cache pressure. The centered player is visible in each frame.

| Viewport | Before | After |
| --- | --- | --- |
| Desktop at 1280 × 800 | [Procedural player while the rig downloads](before/desktop.png) | [Detailed player drawn from Cache Storage](after/desktop.png) |
| Emulated touch at 390 × 844 | [Procedural player while the rig downloads](before/mobile.png) | [Detailed player drawn from Cache Storage](after/mobile.png) |

- Desktop · [Before clip](before/desktop.webm) · [After clip](after/desktop.webm)
- Emulated touch · [Before clip](before/mobile.webm) · [After clip](after/mobile.webm)
