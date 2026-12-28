# Headlight spill and beam haze

On Boston’s rainy Park Street crossing, the shaded road around the manhole picks up warm light. The beams become visible in the air between the car and the crosswalk. High uses separate lamp contacts. Balanced uses a single wider beam. Mobile and direct rendering skip both effects.

| View | Before | After |
| --- | --- | --- |
| Desktop High, 1280 × 800 | [Before](before/desktop.png) | [After](after/desktop.png) |
| Touch Balanced, 390 × 844 | [Before](before/mobile.png) | [After](after/mobile.png) |

[Four seconds of driving in rain](after/drive.mp4)

## Capture

Before uses main at `80cdf2aa148f01407773909a5a2fb830316ed3ab`. After uses the game code at `22e6333e43aea3121be2761ed28c4c494e1dd432`. Both ran from this worktree on loopback. The local server read changed baseline modules with `git show` and served the unchanged files from disk. Service workers and the HTTP cache were bypassed. No capture or timing hooks ship in the game.

The images are unfiltered PNG reads of the game canvas in Photo mode. Both views use the starting Model Y in Boston, rain, 22:03, device scale 1. Each frame used the same simulation steps, rain clock, camera and presentation time within its pair. The touch run entered the game by tapping Play with five touch points and a coarse pointer. Balanced was explicitly selected to show the feature on a phone-sized display. The default touch Auto path was tested separately.

For the stills, the test page seeded random numbers at 112 and held the game loop after the ready frame so models and textures could load. After entering the car it advanced 36 chase frames, one cockpit frame and one more chase frame at 1/60 s each. It then opened Photo mode, set the camera and hour, and rendered with presentation time 2.5. The separate moving clip uses the normal third-person driving loop with an orbit and throttle input at 24 steps per second.

Coordinates below are metres relative to the car, in the order lateral, world height, forward. The front of the car faces map heading 0.555494 radians. The car starts at map coordinates (2318.660888, 3064.626615).

| View | Camera | Look at | Vertical field of view |
| --- | --- | --- | --- |
| Desktop | (6.3, 1.8, 6.9) | (0, 1.04, 3.4) | 54° |
| Touch | (5.6, 1.25, 11.3) | (0, 0.91, 3) | 63° |

## Frame times

Chrome 159.0.8154.113 on an Apple M4 Mac mini with ANGLE Metal. These 20 rainy night drives yielded 6,000 frame intervals and 1,800 separate GPU queries. Each cell gives the median and 95th percentile in milliseconds. All runs stayed on the listed tier.

| Preset and resolved tier | Runs per revision | Frame, main | Frame, branch | GPU, main | GPU, branch |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop High | 4 | 16.7 / 16.8 | 16.7 / 16.8 | 5.925 / 10.632 | 6.932 / 12.684 |
| Desktop Auto → High | 2 | 16.7 / 16.7 | 16.7 / 16.7 | 6.256 / 8.348 | 6.166 / 7.178 |
| Touch Auto → Mobile | 2 | 16.7 / 16.7 | 16.7 / 16.7 | 1.294 / 3.598 | 1.441 / 3.773 |
| Touch Balanced | 2 | 16.7 / 16.7 | 16.7 / 16.7 | 3.173 / 3.978 | 3.169 / 4.029 |

The maximum observed interval was 16.8 ms. Each drive covered 7.03–7.22 m. Frame cadence was consistent with the 60 Hz refresh interval. GPU times varied even on the Mobile path where the effect is off.

The first High comparison had wider GPU variation than desktop Auto running at the same tier. Another Chrome GPU process was active during the first comparison. I repeated High with the same main–branch–branch–main order. The repeat alone measured 5.753 / 6.290 ms on main and 5.742 / 6.380 ms on the branch. The table retains both sets. The pooled High GPU p95 rose by 2.052 ms. These short runs cannot isolate the shader cost from machine load.

## Visual checks

- No console errors, WebGL errors or lost contexts in either screenshot pair, the driving clip or the timed runs. The PNGs were compressed losslessly and the decoded pixels checked against the original canvas captures.
- The normal cockpit and chase cameras were checked in rain. The dashboard stayed clear and the car hid the beam behind it. The exterior High scatter multiplier measured 0.013 in clear weather, 0.055 in fog and 0.05844 in rain. At noon the effect uniforms were zero.
- Separate rainy controls at the screenshot cameras compared checksums over the entire RGBA readback. Main and branch matched on touch Auto at night and noon, desktop High at noon and desktop High with post-processing off at night. The exterior camera submitted one scene render on Mobile and with post-processing disabled, and two renders including the existing post pass on High, on both revisions.

## Repeat the measurement

Use headless Chrome with ANGLE Metal, a fresh browser context per run and the raw modules served from `dist/`. Append the following to the **local HTTP response** for `play3d.js` only.

```js
window.B={ctx:extrasContext,renderer,get keys(){return keys},chase(){if(firstPerson)setView()}};
```

1. Set the viewport and touch input as above. Before loading the game, set local storage keys `spindle-city-sound` to `off`, `spindle-city-ev-v1` to `y`, `spindle-clock-v1:boston` to `{"hour":22}` and `spindle-city-graphics` to the requested preset.
2. Navigate to `/?city=boston&weather=rain`, press Play when enabled, wait four seconds, then call `B.chase()`. Evaluate [sample.js](sample.js) and run `await sampleHeadlights(B)`. Leave the simulation and animation clock running normally. Only the still images and clip use controlled frame steps.
3. Each run settles for 60 frames, takes 90 asynchronous GPU timer queries and then collects 300 animation-frame intervals. The first 120 intervals are stationary. The remaining 180 include holding the accelerator for 900 ms, then coasting. The sampler rejects a missing render, tier change, lost context, disjoint timer batch or failure to move.
4. [runs.json](runs.json) preserves collection order, the resolved tier, movement in metres and the two sample arrays in milliseconds. Pool by viewport, preset and revision, then use nearest-rank percentiles. The GPU query spans the main scene and post-processing. Frame intervals include the entire game loop and display scheduling.

## Limits

The map probes use the existing blocked-area index and oriented car footprints. The shader estimates reflected light from the visible surface color. A thin pole or an object between probes can hide haze at its visible pixels without casting a full volumetric shadow. There is no additional shadow map. These short Mac runs do not establish physical-phone performance, sustained frame rates or thermal behavior.
