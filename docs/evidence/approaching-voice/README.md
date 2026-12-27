# Warm the next resident’s greeting

The walking encounter looks for the closest unobstructed resident just outside talking distance and fetches that person's short hello MP3 at low priority. A new approach target cancels an unfinished speculative fetch for the previous target. Opening the conversation plays the longer introduction. Muted play suppresses the prefetch, and authored voices work without either optional model.

## Paired Boston approach

The test began on Samira’s real sidewalk, 9.2 map units away. It held the usual walk control and kept the normal distance, collision and visibility checks. The browser harness added 800 ms to Samira’s hello request in both versions. The timer started when “Talk to Samira” appeared and ended when her non-silent recorded clip started in the running Web Audio context. The test also typed a food question, verified her subtitle and waited for her recorded reply.

| Prompt to first non-silent audio | Main | Candidate |
| --- | ---: | ---: |
| Desktop, two runs each | 806–808 ms | 15–16 ms |
| Touch emulation, one run each | 808 ms | 14 ms |

The candidate started the single hello request 1.47–1.60 seconds before the Talk prompt. The longer introduction request began after the prompt when the conversation opened. Muted runs made zero requests for Samira’s recordings. The typed food reply played 9–16 ms after submission across the pairings on the local server.

## Packaged Boston startup

Fresh Chrome profiles used the staged Pages builds in ABBA order at 50 ms simulated latency. Each range represents two launches.

| Measurement | Main | Candidate |
| --- | ---: | ---: |
| Controls at 10 Mbps | 1,216–1,219 ms | 1,211–1,224 ms |
| Walking at 10 Mbps | 1,542–1,543 ms | 1,537–1,560 ms |
| First voiced greeting at 10 Mbps | 2,010–2,011 ms | 2,006–2,022 ms |
| Controls at 1.5 Mbps | 4,142–4,150 ms | 4,154–4,165 ms |
| Walking at 1.5 Mbps | 4,451–4,469 ms | 4,460–4,471 ms |
| First voiced greeting at 1.5 Mbps | 4,918–4,929 ms | 4,937–4,939 ms |

The slow-link sample had a 14 ms higher controls median. The meaningful gain was after reaching an alternate resident, under the deliberate clip delay above.

The screenshots show Samira’s actual rendered conversation on desktop and emulated touch. The [gameplay recording](approach.webm) shows the walk and the resulting on-screen exchange. Voice timing was checked separately against the decoded Web Audio samples.

On the packaged localhost repeat runs, desktop controls returned in 532 ms on main and 529–534 ms on the candidate. Touch controls returned in 447 and 448 ms. Both revisions played the opening resident's greeting and answered a typed food question on cold and controlled repeat visits. Browser requests contained no optional model files.

## Full rendering

Boston’s moving-traffic check used High graphics at 900 m with shadows and post-processing. All 45 traffic cars moved in both versions. The short night drives had a 16.8 ms p95 in both viewports. The repeated warm roam benchmark measured a driving p95 of 16.7–16.8 ms on main and 16.8 ms in both candidate runs. Tests used Chrome with Metal on one Mac and 390 × 844 touch emulation. Physical phones, Safari and sustained thermal performance were outside this comparison.
