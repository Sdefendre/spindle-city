# Wet streets and eye adaptation

At the Park Street crossing in Boston, look between the stripes for the amber shop windows. The daytime view shows a passing car and the trees along the curb. [Watch the five-second drive](after/drive.mp4).

| View | Before | After |
| --- | --- | --- |
| Night, High, 1280×800 | [Before](before/desktop.png) | [After](after/desktop.png) |
| Night, Balanced, 390×844 touch | [Before](before/mobile.png) | [After](after/mobile.png) |
| Rainy afternoon, High, 1280×800 | [Before](before/traffic.png) | [After](after/traffic.png) |
| Night, Auto, 390×844 touch | [Before](before/mobile-auto.png) | [After](after/mobile-auto.png) |

The phone-sized reflection pair uses **Balanced** explicitly. Touch Auto chose Mobile and its two PNGs matched byte for byte. Mobile and post-off skip both effects.

## Captures

Before used main at `cab041f5e2c3ab5dbeff8e4358eefb428dc7f3bb`. After used the game at `40066740eec6e4f756760d85dd0d04bb387255e7`. Each ran from its own loopback copy of `dist/` with a fresh Playwright context, DPR 1, sound off and the same starting vehicle. The portrait context used mobile and touch emulation. It reported one touch point and a coarse pointer. The desktop reported zero touch points and did not match the coarse pointer query.

For stills, load `/?city=boston&weather=rain` at 22.00 or 15.25 game hours. Seed Math.random with 123 using a 32-bit LCG (1664525, 1013904223). Step the game frame and its clock at 60 Hz, enter the car, allow scenery to load, switch from cockpit to chase after 20 ticks and open Photo Mode after 45 ticks. Hide controls, leave the Natural filter and 68° FOV, set the photo camera as below and render at 0.75 s. Both builds matched on game time, camera, wetness (1), tier and traffic count. The PNGs are full browser captures. The clip uses the normal High chase camera, a drag back toward center and forward input, with every second game frame encoded at 30 fps.

| View | Game hour | Camera position (m) | Rotation (YXZ order, x/y/z in radians) |
| --- | ---: | --- | --- |
| Storefront | 22.015 | 1549.817041, 1.5, 2038.220953 | −0.14, −1.936099, 0 |
| Traffic | 15.265 | 1540.383105, 1.5, 2038.191655 | −0.14, −3.756099, 0 |

## Frame times

Headless Chrome for Testing 151.0.7922.34 on Apple M4, WebGL 2 via ANGLE Metal. Across 16 runs, the sampler recorded 9,600 animation intervals and 1,920 GPU queries. Each cell is **median / p95 in ms**. Times come from live gameplay with normal animation scheduling, separate from capture.

| View | Revision | Parked frame | Driving frame | Parked GPU |
| --- | --- | ---: | ---: | ---: |
| Desktop High | Before | 6.9 / 7.7 | 6.9 / 7.8 | 5.46 / 5.81 |
| Desktop High | After | 6.9 / 7.9 | 6.9 / 7.6 | 5.66 / 5.85 |
| Desktop Auto → High | Before | 6.9 / 7.8 | 6.9 / 8.0 | 5.50 / 6.47 |
| Desktop Auto → High | After | 6.9 / 8.2 | 6.9 / 7.6 | 5.75 / 7.71 |
| Touch Auto → Mobile | Before | 6.9 / 7.8 | 6.9 / 7.3 | 1.68 / 1.97 |
| Touch Auto → Mobile | After | 6.9 / 7.5 | 6.9 / 7.6 | 1.66 / 2.05 |
| Touch Balanced | Before | 6.9 / 8.0 | 6.9 / 7.6 | 2.63 / 2.96 |
| Touch Balanced | After | 6.9 / 7.7 | 6.9 / 7.7 | 2.78 / 3.18 |

Desktop High and Auto added about 0.20 and 0.25 ms to median GPU time. Auto's GPU p95 rose by 1.24 ms, with substantial variation between runs. Neither desktop mode lost median frame cadence. Touch Balanced added 0.15 ms to median GPU time. The short runs cover one street on a Mac. They cannot establish sustained performance, iPhone frame rate or thermal behavior.

### Repeat the timing run

1. Append `window.bench={ctx:extrasContext,renderer,camera,keys}` to the local response for `play3d.js`. This test hook is absent from the shipped files. Use a fresh context for each run with the sizes above. Enable GPU acceleration and Metal, and check that the WebGL timer extension is available.
2. Set `spindle-city-sound` to `off`, `spindle-city-ev-v1` to `y`, `spindle-clock-v1:boston` to `{"hour":15.25}` and `spindle-settings-v1` to `{"quality":"high","post":"on"}`, changing quality per row. Load the same rain URL, start driving and switch to chase with V. Wait 2.8 s.
3. Evaluate [sample.js](sample.js) in the page and call `await sample({warm:45,frames:240,queries:120,moving:true})`. Each run warms up for 45 frames and records 240 parked animation intervals. A separate batch of asynchronous WebGL timer queries wraps the main presentation render, including post-processing. The driving phase holds forward for 1.05 s and coasts through 2.5 s total. Live traffic and the clock continue throughout.
4. Run Before, After, After, Before for each preset. Pool each revision and preset separately, using nearest-rank percentiles. [Raw samples](runs.json) include active tiers, camera positions, frame intervals, GPU times and console findings.

## Visual and browser checks

Both viewports covered clear afternoon, golden hour, rain and drying streets at night, cockpit, chase, walking, Balanced and post-off. Touch checks included starting the game, switching views, exiting the car and moving with the joystick. No browser errors or WebGL warnings appeared. A faint dotted arc on the asphalt is visible in both night builds.

The clear afternoon cockpit held 1.04 exposure. On foot, looking up toward the sky brought exposure to 0.984. Returning to the street brought it back to 1.036 over about 3.4 s. The meter samples before grading, so the exposure correction cannot feed back into its input.

In the HDR pass, wet asphalt writes a negative mask into the half-float target's alpha channel. Only that material can initiate a reflection. The trace uses 20 steps on High and 10 on Balanced, then four refinements. Rough patches blur the result. Off-screen and hidden geometry cannot be recovered from screen depth, and thin objects can drop out. Low-confidence hits fade to the existing environment reflection. Physical phones and Safari were not tested.
