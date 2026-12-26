# Index fixed street props for collision checks

Walking and driving check nearby trees, lamp posts and other fixed street props in a 32 m grid. Streamed traffic-signal poles stay in the live collision list. The order and shape tests stay the same.

## Collision work in Boston

A diagnostic run captured 5,582 fixed colliders and 40 streamed signal poles from Boston. The same 14,000 seeded queries used both versions, with six timed runs per version on Node 22. Every walking result and car hit type matched.

| Query workload | Main median | Candidate median |
| --- | ---: | ---: |
| Walking | 1,038.05 ms | 8.86 ms |
| Car collision | 209.50 ms | 8.69 ms |

Chrome with Metal on an Apple M4 Pro also timed the complete car collision checks on the same 7.5-second nighttime drive in ABBA order. Each run reached 40 mph with 45 moving traffic vehicles, the High preset, a 900 m view distance, shadows and post-processing. Timed collision checks fell from 37.6–38.7 ms to 13.0–13.1 ms in each drive, about 66% less. Driving held at 59.2–59.3 FPS on both versions. The touch pair used the on-screen accelerator and both runs reached 20 mph at 57.8 FPS. The committed screenshots and gameplay clip show the night cockpit on the same road.

The staged desktop roam benchmark also tested the parked cockpit, driving and exterior. Driving p95 was 16.8 ms on both versions and the parked and exterior samples were near the 60 Hz ceiling. The savings provide CPU headroom on this device.

## Startup and local dialogue

`START_TALK=1 node scripts/benchmark-start.cjs http://127.0.0.1:8793/ http://127.0.0.1:8794/` tested staged Pages builds in ABBA order. The slow pair used `START_MBPS=1.5`. Both speeds had 50 ms simulated latency.

| Metric | Main | Candidate |
| --- | ---: | ---: |
| Controls at 10 Mbps | 1,222–1,223 ms | 1,221–1,226 ms |
| Walking at 10 Mbps | 1,547–1,696 ms | 1,555–1,556 ms |
| First voiced greeting at 10 Mbps | 2,016–2,154 ms | 2,009 ms |
| Controls at 1.5 Mbps | 4,140–4,155 ms | 4,144–4,147 ms |
| First voiced greeting at 1.5 Mbps | 4,927–4,940 ms | 4,909–4,939 ms |
| Cached desktop controls over loopback | 545–553 ms | 545–552 ms |

In an additional desktop and touch smoke test, the candidate started Avery's non-silent greeting within 2 ms of the Talk prompt. The spoken coffee reply began 11–17 ms after submitting the typed question. Both optional models stayed unloaded. Touch was emulated in Chrome on the M4 Pro.
