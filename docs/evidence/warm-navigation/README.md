# Open the cached city shell when HTML headers are slow

A public Boston touch revisit took 10.16 seconds to reach the controls.
The HTML response started at 9.80 seconds. Its compact map and game
bundle arrived from Cache Storage immediately after the document.

The service worker now gives same-scope game navigation 750 ms to
receive response headers before it can use its versioned cached shell.
A cache miss waits on its first network request. The revalidation can
reach headers in the background, and the fallback keeps the playable
HTML it used. A fast foreground response can update the cache normally.
This directly addresses a wait for response headers.

[Desktop before](before/desktop.png) · [Desktop after](after/desktop.png) ·
[Touch before](before/mobile.png) · [Touch after](after/mobile.png)

[Before recording](before/desktop.webm) · [After recording](after/desktop.webm)

## Warm Boston with a 9.8 s HTML header delay

The origin server held a normal warm reload at the HTTP layer for
9.8 seconds before it sent headers. Both stages used byte-identical
packed HTML, game JavaScript and compact city maps. Each input had two
runs per build in alternating order with the HTTP cache cleared.
The active service worker already held the shell, map and game bundle.
The player used normal walking and quick chat with both optional
model downloads off.

| Median from warm navigation | Desktop before | Desktop after | Touch before | Touch after |
| --- | ---: | ---: | ---: | ---: |
| First HTML byte | 9.81 s | 0.76 s | 9.81 s | 0.76 s |
| Controls ready | 10.22 s | 1.16 s | 10.19 s | 1.13 s |
| Walking | 10.98 s | 1.89 s | 10.72 s | 1.82 s |
| First audible approach greeting | 11.51 s | 2.43 s | 11.36 s | 2.48 s |
| First audible typed reply | 12.05 s | 3.00 s | 12.02 s | 3.09 s |

There was one origin request and one navigation in each timed
reload. In the candidate, the delayed response referenced a bundle
the player had never loaded. The recorded reply played before its
headers arrived, the game stayed on the same page and the existing
cached shell stayed playable.

A fast fresh response won the race and updated the cache. Removing
the shell from Cache Storage made the game use the original
delayed response. A late 503 kept the cached page.

The real-worker upgrade test kept the old release active during a
drive. Pressing Reload now installed the new worker and reached
walking with the new versioned shell while the server was still
delaying the navigation. The site URL and a saved local setting
survived the update.

## Cold Boston on a simulated 1.5 Mbps link

| Median from fresh navigation | Desktop before | Desktop after | Touch before | Touch after |
| --- | ---: | ---: | ---: | ---: |
| Controls ready | 3,791 ms | 3,760 ms | 3,665 ms | 3,675 ms |
| Walking | 4,098 ms | 4,057 ms | 3,953 ms | 3,952 ms |
| First audible greeting | 4,631 ms | 4,593 ms | 4,492 ms | 4,500 ms |
