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

The stills compare main at `d8c685169fc24abeb977f06e9697b67b73113b15` with the updated lighting branch. No waypoint or damaged vehicle was active in these views. The driving clip and timing runs compare `80cdf2aa` with `2c05edf`, before the waypoint, smoke and wire adjustments. Each ran from its own loopback copy of `dist/` with a fresh Playwright context, DPR 1, sound off and the same starting vehicle. The portrait context used mobile and touch emulation. It reported one touch point and a coarse pointer. The desktop reported zero touch points and did not match the coarse pointer query.

For stills, load `/?city=boston&weather=rain` at 22.00 or 15.25 game hours. Seed Math.random with 123 using a 32-bit LCG (1664525, 1013904223). Step the game frame and its clock at 60 Hz, enter the car, allow scenery to load, switch from cockpit to chase after 20 ticks and open Photo Mode after 45 ticks. Hide controls, leave the Natural filter and 68° FOV, set the photo camera as below and render at 0.75 s. Both builds matched on game time, camera, wetness (1), tier and traffic count. The PNGs are full browser captures. The clip uses the normal High chase camera, a drag back toward center and forward input, with every second game frame encoded at 30 fps.

| View | Game hour | Camera position (m) | Rotation (YXZ order, x/y/z in radians) |
| --- | ---: | --- | --- |
| Storefront | 22.015 | 1549.817041, 1.5, 2038.220953 | −0.14, −1.936099, 0 |
| Traffic | 15.265 | 1540.383105, 1.5, 2038.191655 | −0.14, −3.756099, 0 |

## Contact shadows and rain

Look below the blue car in the [afternoon capture](after/traffic.png). The shadow still darkens the asphalt, and the reflection reaches the wheels. The overlay materials use ordinary source-alpha blending for color and preserve destination alpha. This keeps the signed road mask intact without another render pass.

To check the mask directly, freeze the rainy afternoon scene above. Place a route target 100 map units ahead and set the chase camera to (1542.504276, 2.45, 2037.816641) with rotation (−0.18, −2.586099, 0). Read the ungraded HDR scene target with `readRenderTargetPixelsAsync` after each render. Hide the vehicle shadows, route ribbon and rain streaks, then enable each alone and all together. Count pixels where alpha crossed from below −0.02 to at least −0.02. This comparison uses the PR immediately before the fix (`d43c9c0`) and after it (`2c05edf`). Main has no mask.

| Desktop High overlay | Wet pixels with a color change | Masks lost before fix | Masks lost after fix |
| --- | ---: | ---: | ---: |
| Vehicle contact shadows | 24,684 | 17,146 | 0 |
| Route ribbon | 7,287 | 7,178 | 0 |
| Rain streaks | 1,843 | 592 | 0 |
| All three together | 33,726 | 24,912 | 0 |

The last row counts each pixel once, even where multiple overlays cross it. With the fix, every wet pixel retained its exact alpha on desktop High and touch Balanced. On touch Balanced, the combined overlays changed color on 30,669 wet pixels. Neither run marked any new pixels as wet.

The route ribbon sits on the road. The waypoint shaft and ring need to stay legible above it. They use the larger of the marker and surface alpha for each covered sample. Smoke and translucent wires keep the original scene depth and attenuate the mask in proportion to opacity. In a separate chase check with a target 29 map units ahead, the pin and ring produced no new wet pixels on either viewport. One smoke sprite at 45% opacity softened the mask on 7,599 wet pixels on desktop and 8,418 on touch without erasing any of them.

## Frame times

Headless Chrome for Testing 151.0.7922.34 on Apple M4, WebGL 2 via ANGLE Metal. Across 20 runs, the sampler recorded 11,771 animation intervals and 2,400 GPU queries. Each cell is **median / p95 in ms**. Times come from live gameplay with normal animation scheduling, separate from capture.

| View | Revision | Parked frame | Driving frame | Parked GPU |
| --- | --- | ---: | ---: | ---: |
| Desktop High | Before | 6.9 / 8.1 | 6.9 / 7.7 | 5.55 / 5.93 |
| Desktop High | After | 6.9 / 7.9 | 6.9 / 7.3 | 5.71 / 5.98 |
| Desktop Auto → High | Before | 7.0 / 13.3 | 7.0 / 13.9 | 6.06 / 15.41 |
| Desktop Auto → High | After | 7.0 / 14.0 | 6.9 / 8.5 | 7.39 / 15.98 |
| Touch Auto → Mobile | Before | 6.9 / 8.1 | 6.9 / 8.0 | 1.06 / 2.63 |
| Touch Auto → Mobile | After | 6.9 / 7.6 | 6.9 / 7.7 | 1.00 / 3.43 |
| Touch Balanced | Before | 6.9 / 7.6 | 6.9 / 7.8 | 3.03 / 6.30 |
| Touch Balanced | After | 6.9 / 8.0 | 6.9 / 7.9 | 2.93 / 5.57 |

Median parked and driving intervals stayed between 6.9 and 7.0 ms. Desktop High added 0.16 ms of median GPU time. Desktop Auto selected High throughout, with a 1.33 ms increase in pooled median GPU time. The first Auto set varied substantially across runs on both builds. Its GPU p95 reached 16.84 ms on main and 16.99 ms with the change. In the repeat, all four runs had a parked frame p95 at or below 8.0 ms. The pooled results include both sets. These short runs cover one street on a Mac. They cannot establish sustained performance, iPhone frame rate or thermal behavior.

### Repeat the timing run

1. Append `window.bench={ctx:extrasContext,renderer,camera,keys}` to the local response for `play3d.js`. This test hook is absent from the shipped files. Use a fresh context for each run with the sizes above. Enable GPU acceleration and Metal, and check that the WebGL timer extension is available.
2. Set `spindle-city-sound` to `off`, `spindle-city-ev-v1` to `y`, `spindle-clock-v1:boston` to `{"hour":15.25}` and `spindle-settings-v1` to `{"quality":"high","post":"on"}`, changing quality per row. Load the same rain URL, start driving and switch to chase with V. Wait 2.8 s.
3. Evaluate [sample.js](sample.js) in the page and call `await sample({warm:45,frames:240,queries:120,moving:true})`. Each run warms up for 45 frames and records 240 parked animation intervals. A separate batch of asynchronous WebGL timer queries wraps the main presentation render, including post-processing. The driving phase holds forward for 1.05 s and coasts through 2.5 s total. Live traffic and the clock continue throughout.
4. Run Before, After, After, Before for each preset. Desktop Auto showed higher variability on both revisions, so I repeated that preset in reverse order (After, Before, Before, After) and kept both sets. Pool each revision and preset separately, using nearest-rank percentiles. [Raw samples](runs.json) include active tiers, camera positions, frame intervals, GPU times and console findings.

## Visual and browser checks

Both viewports covered clear afternoon, golden hour, rain and drying streets at night, cockpit, chase, walking, Balanced and post-off. Touch checks included starting the game, switching views, exiting the car and moving with the joystick. No browser errors or WebGL warnings appeared. A faint dotted arc on the asphalt is visible in both night builds.

The clear afternoon cockpit held 1.04 exposure. On foot, looking up toward the sky brought exposure to 0.984. Returning to the street brought it back to 1.036 over about 3.4 s. The meter samples before grading, so the exposure correction cannot feed back into its input.

In the HDR pass, wet asphalt writes a negative mask into the half-float target's alpha channel. Only that material can initiate a reflection. The trace uses 20 steps on High and 10 on Balanced, then four refinements. Rough patches blur the result. Off-screen and hidden geometry cannot be recovered from screen depth, and thin objects can drop out. Low-confidence hits fade to the existing environment reflection. Physical phones and Safari were not tested.
