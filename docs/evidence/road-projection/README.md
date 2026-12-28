# Reduce work when choosing the nearest road

Road projection keeps the closest segment found so far. A candidate already farther away on either axis cannot win the distance comparison. The search computes the heading once for the winning segment. It keeps the existing road order, eligibility filters and strict distance comparison.

| Boston benchmark | Main median | Candidate median |
| --- | ---: | ---: |
| Desktop startup road lookups | 20.55 ms | 14.80 ms |
| Touch-emulated startup road lookups | 19.80 ms | 14.05 ms |
| Desktop street detail construction | 54.50 ms | 51.05 ms |
| Touch-emulated street detail construction | 54.20 ms | 48.90 ms |
| Desktop replay of 24 startup traces | 483.05 ms | 268.55 ms |
| Touch-emulated replay of 24 startup traces | 468.95 ms | 269.40 ms |

Each Boston startup trace contains 14,568 real road lookups. The candidate computed 14,568 headings, down from 362,470. The timings used Chrome on the same Mac in alternating baseline and candidate runs.

The comparison preserved the returned road, projected coordinates, distance and heading in 36,195 recorded startup queries and 96,813 boundary probes across Boston, Fall River and New Bedford. It also matched every result in 9,440 bridge and tunnel clearance probes. The 322 street detail meshes and 3,234 collider records in those cities matched, including index and attribute bytes and instance matrices.

Standard and High-render roaming held 16.7–16.8 ms driving p95. All four 7.5-second rainy night cockpit runs reached 40 mph with 45 moving vehicles, shadows, mirrors, post-processing and a 900 m draw distance. FPS measured 59.2–59.3 on desktop and 59.3–60.0 under touch emulation. Rainy walking also held 60 FPS. The paired screenshots and [drive clip](drive.webm) show the rainy Boston cockpit.

Cold and cached visits exercised walking, Avery's non-silent greeting and a recorded answer to a typed question without an optional model request.

At 10 Mbps, staged Pages controls were ready in 1.179–1.195 s on main and 1.179–1.185 s on the candidate. At 1.5 Mbps, the two paired sets measured 4.125–4.153 s on main and 4.144–4.162 s on the candidate. Each run used a fresh browser profile and 50 ms latency.
