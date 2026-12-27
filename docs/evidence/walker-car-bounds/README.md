# Skip distant cars during player collision checks

The walking collision path checks each car against the player’s position. A conservative bound around the existing vehicle footprint rejects cars that are too far away before rotating into car coordinates. Close cars and cars on the bound still use the original side and forward comparisons.

## Matching collision results

A replay used 180 captured Boston walking queries and their complete car snapshots. All results matched. Another 35,280 probes covered both player radii, 360 headings and points inside, on and outside the footprint edges. Every result matched on those probes as well.

Across four timings per revision, 108,000 repetitions of the captured car checks took a median of 135.01 ms on main and 17.36 ms on the candidate. The sampled walk was clear of the cars, so the bounds rejected every car before projection. The replay measures the car checks separately from map and pedestrian collision work.

## Boston with full rendering

The on-foot runs used Chrome with Metal, High graphics, a 900 m draw distance, shadows and post-processing. Each walk lasted 7.5 seconds, with 44 or 45 moving traffic cars measured in each sample. Both revisions averaged 60 FPS and the walking p95 ranged from 16.7 to 16.8 ms. Forward motion covered about 22.5 map units. Timings for the complete walking collision function varied across runs.

A timer around the car scan in the browser recorded 3.0–3.8 ms on main and 1.8 ms on the candidate across each 7.5-second desktop walk. The emulated touch pair measured 4.3 and 1.9 ms. Each sample made 902 car checks. The visual comparison shows the same sidewalk, player and approaching residents.

The staged cold launches reached controls in 1.217–1.227 s on main and 1.213–1.222 s on the candidate at 10 Mbps and 50 ms. The 1.5 Mbps controls ranges were 4.141–4.199 s and 4.144–4.171 s. Both revised profiles supported walking, a non-silent greeting and a voiced typed reply using the local recordings. The repeat dialogue tests made no optional model requests.

The [gameplay clip](walk.webm) records the walk along Beacon Street. The browser tests used Chrome with desktop and emulated touch viewports on one Mac. Physical phones and Safari are unverified.

The separate Boston night check stepped out of the player’s car, got back in and drove on both revisions. All 45 traffic cars moved. Four warm roam samples had 16.7–16.8 ms driving p95.
