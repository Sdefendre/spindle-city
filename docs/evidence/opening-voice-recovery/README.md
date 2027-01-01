# Recover a stalled opening voice recording

If the startup MP3 is still pending 650 ms after an encounter asks for it, the active turn cancels that warm fetch and requests the same authored recording at high priority.
The retry bypasses the HTTP cache queue so it can reach the origin while the first response is still pending inside a service worker.
The replacement can be reused after its audio decodes successfully. An undecodable response leaves the next turn free to request the recording. Leaving before the deadline cancels the active speech wait and leaves the shared warm clip available.

[Desktop before](before/desktop.png) · [Desktop after](after/desktop.png) · [Touch before](before/mobile.png) · [Touch after](after/mobile.png)

[Before recording](before/desktop.webm) · [After recording](after/desktop.webm)

## Boston with the first response held for 6.8 seconds

Fresh Chromium contexts walked normally to Avery in staged Pages builds. Each viewport had two runs per build in alternating order. Both optional model downloads stayed off.

| Approach prompt to first non-silent greeting | Before | After |
| --- | ---: | ---: |
| Desktop | 5,294 ms | 721 ms |
| Emulated touch | 5,199 ms | 716 ms |

The server also sent HTTP headers and the first 128 bytes of an MP3 before holding the remaining body.

| Trigger with the first body held | Before | After |
| --- | ---: | ---: |
| Approach greeting | 5,249 ms | 718 ms |
| Open conversation | 4,978 ms | 751 ms |
| Submit typed reply | 4,781 ms | 713 ms |

With a controlling service worker, the held approach greeting went from 5,331 to 715 ms. The controlled body-stall checks also recovered the approach greeting, conversation greeting and typed reply.
Playback matched the authored recording and its expected offset in every paired case. Closing the chat during the initial wait produced no speech or replacement fetch for that turn.

The first implementation retried through the normal HTTP cache. The controlled server trace showed that the replacement request queued behind the stalled response. The shipped retry uses the HTTP cache bypass for that handoff.

## Healthy startup

| Input and link | Controls before → after | Walking before → after | First audible greeting before → after |
| --- | ---: | ---: | ---: |
| Desktop, 1.5 Mbps | 3,745 → 3,751 ms | 4,040 → 4,034 ms | 4,574 → 4,569 ms |
| Touch, 1.5 Mbps | 3,663 → 3,657 ms | 3,936 → 3,941 ms | 4,482 → 4,489 ms |
| Desktop, 10 Mbps | 1,019 → 1,026 ms | 1,316 → 1,329 ms | 1,841 → 1,848 ms |
| Touch, 10 Mbps | 942 → 941 ms | 1,234 → 1,240 ms | 1,856 → 1,774 ms |
