# Recovering a slow Boston start

When the first frame is still pending after 12 seconds, the startup panel
shows "Still loading the city. You can wait or retry." Retry reloads the
same URL. The original request can still finish normally, and the first
rendered frame replaces the message with the movement controls and hides
Retry. A failed map still shows the specific error message.

The paired browser test held the compact Boston map request beyond the
advisory threshold. Both sides loaded the same staged city data. No raw
map or extra navigation was requested while the compact map was held.

[Desktop before](before/desktop.png) · [Desktop after](after/desktop.png) ·
[Touch before](before/mobile.png) · [Touch after](after/mobile.png)

[Before recording](before/desktop.webm) · [After recording](after/desktop.webm)

## Healthy startup

Each pair used fresh Chromium profiles. Desktop and emulated touch
followed the actual controls into Boston. Each build ran twice per input
and network speed in alternating order, with 50 ms added latency.
The greeting endpoint includes the first audible samples of Avery’s
existing recording.

| Input and network | Controls before → after | Walking before → after | First audible greeting before → after |
| --- | ---: | ---: | ---: |
| Desktop at 1.5 Mbps | 3,783 → 3,763 ms | 4,090 → 4,067 ms | 4,625 → 4,600 ms |
| Touch at 1.5 Mbps | 3,678 → 3,680 ms | 3,956 → 3,967 ms | 4,509 → 4,508 ms |
| Desktop at 10 Mbps | 1,033 → 1,025 ms | 1,347 → 1,343 ms | 1,870 → 1,866 ms |
| Touch at 10 Mbps | 942 → 942 ms | 1,234 → 1,245 ms | 1,948 → 1,771 ms |

The recovery timer starts once the startup shell parses. The held-map
test covers the wait after the title has arrived.

## Held and failed requests

| Case | Observed result |
| --- | --- |
| Compact Boston map held | Retry appeared at 12,013 ms on both inputs and fit the touch viewport. |
| Original request released | The first frame drew after the held request arrived. Retry hid and the player could walk. The original navigation made one compact request. |
| Retry clicked or tapped | The old request was canceled. The second navigation kept the city, weather query and fragment. Walking opened after the normal load. |
| Compact map returned 404 | The raw Boston map loaded on the same navigation. |
| Both map requests returned 404 | The city-map error and Retry appeared immediately. |
