# Recover a stalled opening voice recording

If the startup MP3 is still pending 650 ms after an encounter asks for it, the active turn cancels that warm fetch and requests the same authored recording at high priority.
The retry bypasses the HTTP cache queue so it can reach the origin while the first response is still pending inside a service worker.
The successful recording is available to later turns. Leaving before the deadline cancels the active speech wait and leaves the shared warm clip available.

[Desktop before](before/desktop.png) · [Desktop after](after/desktop.png) · [Touch before](before/mobile.png) · [Touch after](after/mobile.png)

[Before recording](before/desktop.webm) · [After recording](after/desktop.webm)

## Boston with the first response held for 6.8 seconds

Fresh Chromium contexts walked normally to Avery in staged Pages builds. Each viewport had two runs per build in alternating order. Both optional model downloads stayed off.

| Approach prompt to first non-silent greeting | Before | After |
| --- | ---: | ---: |
| Desktop | 5,312 ms | 717 ms |
| Emulated touch | 5,241 ms | 716 ms |

The server also sent HTTP headers and the first 128 bytes of an MP3 before holding the remaining body.

| Trigger with the first body held | Before | After |
| --- | ---: | ---: |
| Approach greeting | 5,303 ms | 719 ms |
| Open conversation | 4,992 ms | 753 ms |
| Submit typed reply | 4,698 ms | 713 ms |

With a controlling service worker, the held approach greeting went from 5,299 to 709 ms. The controlled body-stall checks also recovered the approach greeting, conversation greeting and typed reply.
Playback matched the authored recording and its expected offset in every paired case. Closing the chat during the initial wait produced no speech or replacement fetch for that turn.

The first implementation retried through the normal HTTP cache. The controlled server trace showed that the replacement request queued behind the stalled response. The shipped retry uses the HTTP cache bypass for that handoff.

## Healthy startup

| Input and link | Controls before → after | Walking before → after | First audible greeting before → after |
| --- | ---: | ---: | ---: |
| Desktop, 1.5 Mbps | 3,743 → 3,758 ms | 4,032 → 4,040 ms | 4,565 → 4,576 ms |
| Touch, 1.5 Mbps | 3,667 → 3,682 ms | 3,943 → 3,956 ms | 4,490 → 4,507 ms |
| Desktop, 10 Mbps | 1,041 → 1,020 ms | 1,352 → 1,321 ms | 1,872 → 1,848 ms |
| Touch, 10 Mbps | 938 → 935 ms | 1,231 → 1,234 ms | 1,957 → 1,859 ms |
