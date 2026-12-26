# Map preview performance

The map still plots the same route. The planner reuses its search buffers, and collision checks skip distant buildings and reuse the water classification only in cells clear of polygon boundaries. The screenshots show the route to Bicentennial Park from the default vehicle at spawn. The [clip](after/routes.mp4) shows the street map updating as the selected landmark changes.

| View | Before | After |
| --- | --- | --- |
| Desktop, 1280 × 800 | [Before](before/desktop.png) | [After](after/desktop.png) |
| Touch emulation, 390 × 844 | [Before](before/mobile.png) | [After](after/mobile.png) |

## Time per map selection

Measured on a Mac in Chromium with WebGL 2 and `?lights=off`. The baseline game files are those in `bd6625b`. Each number is the median of nine rounds, with each round averaging all seven destinations.

| City and viewport | Before | After |
| --- | ---: | ---: |
| Fall River, desktop | 30.03 ms | 1.64 ms |
| New Bedford, desktop | 1.77 ms | 0.31 ms |
| Fall River, touch emulation | 29.10 ms | 1.31 ms |

The interval covers the synchronous destination change handler, including route planning, text updates and canvas draw commands. Browser paint, GPU presentation, game startup and frame rate are outside this measurement. Touch emulation uses the desktop CPU. A physical phone may perform differently.

## Repeat the comparison

1. Serve each revision on a separate local port so the service worker cannot mix versions. For example, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory dist` for the first revision and use port 8001 for the second.
2. Visit `http://127.0.0.1:8000/?lights=off` or the corresponding second address. Select a city, start driving with the default vehicle and open the map before moving. Leave it on the default driving visualization.
3. Run [measure-map.js](measure-map.js) in the browser console. It rotates the starting destination, runs two warmup rounds and nine timed rounds, then restores the selected destination. Compare the middle value of `summary` in milliseconds and check that `statuses` matches between versions.
4. For the touch check, use a 390 × 844 viewport with touch emulation active before loading the game. Tap Start driving and Map. After timing, select Bicentennial Park and tap Street map to check the route line and stop distance.
