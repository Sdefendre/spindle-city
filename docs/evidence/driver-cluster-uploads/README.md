# Skip identical driver cluster uploads

The driver cluster repaints when its displayed speed, gear, units, road label, steering lines or assist status changes. The centre map keeps its traffic and navigation refresh cadence. A different cluster texture repaints when it takes ownership of the shared canvas.

A browser compared the complete centre and cluster canvas pixels at 13 steps. The steps exercised day and night, the Park-to-Drive threshold, displayed speed, reverse, units, steering, assist, road labels and switching between cluster-equipped interiors. Both canvases matched at every step.

## Boston Model X at night

Chrome with Metal used High graphics, a 900 m view distance, shadows and post-processing. A WebGL call counter tracked uploads of the actual driver display canvas. The parked sample lasted eight seconds. Driving lasted 7.5 seconds and reached 40 mph.

| Driving measurement | Main | Candidate |
| --- | ---: | ---: |
| Parked desktop cluster uploads | 60–61 | 0 |
| Parked touch cluster uploads | 61 | 0 |
| Desktop driving cluster uploads | 56 | 37 |
| Touch driving cluster uploads | 56 | 38 |
| Desktop driving FPS | 59.2 | 59.2 |
| Touch driving FPS | 59.3 | 59.3 |

The driving windows had 56–57 centre screen uploads per revision, and p95 stayed within 16.7–16.8 ms across the night samples. This test measures fewer texture uploads during normal display operation.

In the staged fresh-profile startup comparisons at 10 Mbps and 50 ms latency, Boston controls appeared in 1.222–1.226 s on main and 1.216–1.220 s on the candidate. At 1.5 Mbps the ranges were 4.136–4.149 s and 4.146–4.154 s. Walking and voiced greetings were sampled in both profiles. The controlled repeat dialogue tested recorded replies and watched for optional model requests.

Separate full-render diagnostics confirmed that all 45 Boston traffic cars moved on both revisions in desktop and touch emulation. Four warm roam runs held 16.8 ms driving p95. The [driving clip](drive.webm) shows the Model X cluster, centre map and exterior camera. Physical phones, Safari and sustained thermal performance were outside this Chrome comparison.
