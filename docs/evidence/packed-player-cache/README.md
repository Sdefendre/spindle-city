# Boston player detail on repeat visits

The service worker can reuse the content-hashed player rig from either browser cache. It saves a usable HTTP-cache hit into the existing bounded asset cache. A miss or cached error falls back to one normal origin request. The original compact archive remains on the regular asset path.

The staged server held repeat rig requests for 1.6 seconds. Each median uses two fresh profiles per build in ABBA order. The browser recorded the first visible skinned player draw with the same 69-bone rig and 1024 × 1024 uploaded texture.

| First controlled repeat | Main | Candidate |
| --- | ---: | ---: |
| Desktop textured player draw | 1,795 ms | 668 ms |
| Emulated touch textured player draw | 1,789 ms | 640 ms |
| Origin rig requests across cold, repeat and cleared-HTTP visits | 3 | 1 |

After the HTTP cache was cleared, the candidate's asset cache served the third visit. Removing the player archive from both caches exercised origin recovery.

The captures show the same Boston walk view at the same scheduled time after navigation. The viewpoint follows the player centered on the sidewalk.

| Viewport | Before | After |
| --- | --- | --- |
| Desktop at 1280 × 800 | [Player before detail arrived](before/desktop.png) | [Textured player from cache](after/desktop.png) |
| Emulated touch at 390 × 844 | [Player before detail arrived](before/mobile.png) | [Textured player from cache](after/mobile.png) |

- Desktop · [Before clip](before/desktop.webm) · [After clip](after/desktop.webm)
- Emulated touch · [Before clip](before/mobile.webm) · [After clip](after/mobile.webm)
