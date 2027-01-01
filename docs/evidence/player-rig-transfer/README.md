# Boston player rig transfer

Pages repacks the same 3,767,888-byte player GLB by grouping byte lanes before gzip. The Node 22 release archive drops from 1,831,828 to 1,652,755 bytes. Decoding restores the original model, including skin, animations, WebP textures and padding, byte for byte.

The browser recorded the first draw of a skinned player mesh with an uploaded 1024 × 1024 texture. Each median uses two fresh profiles per build in ABBA order. Both builds use the same staged Pages packaging, route, controls and game settings.

| Boston first detailed player draw | Main | Candidate |
| --- | ---: | ---: |
| Desktop with the player response paced at 1.5 Mbps | 9.955 s | 9.016 s |
| Emulated touch with the player response paced at 1.5 Mbps | 9.946 s | 9.010 s |
| Desktop with the entire page throttled to 10 Mbps | 3.919 s | 3.643 s |
| Emulated touch with the entire page throttled to 10 Mbps | 3.921 s | 3.630 s |

The whole-page 10 Mbps tests reached controls in about one second on both builds. The two model-only screenshots per build were requested at the same offset for their viewport. The player is centered in the street view.

| Viewport | Before | After |
| --- | --- | --- |
| Desktop at 1280 × 800 | [Player before detail arrived](before/desktop.png) | [Player after the detailed model drew](after/desktop.png) |
| Emulated touch at 390 × 844 | [Player before detail arrived](before/mobile.png) | [Player after the detailed model drew](after/mobile.png) |

- Desktop · [Before clip](before/desktop.webm) · [After clip](after/desktop.webm)
- Emulated touch · [Before clip](before/mobile.webm) · [After clip](after/mobile.webm)

The staged browser also drew the detailed model after a missing or corrupt optimized archive. Local raw modules used the standard gzip, and a simulated host-expanded response loaded the exact optimized model.
