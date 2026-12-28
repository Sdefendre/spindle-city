# Start NPC speech about 200 ms sooner

The authored Kokoro clips begin with a quiet lead-in. Playback now skips the first 200 ms when every sample in that prefix stays below about −65 dBFS on every channel. The source uses the original decoded buffer, and the mouth animation follows the same playback offset. Open-ended speech and recordings with early signal use the normal zero offset.

| Boston, Avery | Main | Candidate |
| --- | ---: | ---: |
| Desktop cold, Talk prompt to approach voice | 366–367 ms | 165–166 ms |
| Desktop cold, typed submit to reply voice | 361–362 ms | 152–160 ms |
| Desktop repeat, Talk prompt to approach voice | 362–368 ms | 163–166 ms |
| Desktop repeat, typed submit to reply voice | 351–364 ms | 164–168 ms |
| Touch-emulated cold, Talk prompt to approach voice | 362 ms | 164 ms |
| Touch-emulated cold, typed submit to reply voice | 366 ms | 166 ms |

The desktop game ran in baseline, candidate, candidate, baseline order. A silent analysis branch measured when the playing Web Audio voice source crossed 0.01 absolute amplitude, about −40 dBFS. These times describe the source signal before the existing mix and output device. The cold and controlled repeat runs played the recorded replies with both optional models unloaded.

At 1.5 Mbps, Samira's modal greeting fell from 756 ms to 556–557 ms after opening the conversation. The typed reply started at 482 ms versus 680 ms after submission. When typing began 200 ms after the greeting became audible, the full open-to-reply sequence fell from 1,672 ms to 1,273–1,274 ms. The fixture positioned the player on Samira's real sidewalk and used the existing approach, dialogue and audio flow.

The original 432 MP3 files matched byte for byte. Chromium decoded the full bank at 44.1 and 48 kHz. The highest peak in the first 200 ms was about −69 dBFS, and the earliest signal above 0.01 was about 240 ms. Offline Web Audio rendered 24 representative recordings at each rate. Every rendered sample matched the corresponding original sample after the skipped prefix.

The staged Pages startup benchmark reports source start and onset estimated from decoded samples. At 10 Mbps, Boston reached controls in 1.154–1.156 s on main and 1.154 s on the candidate. Estimated greeting onset after the prompt moved from 352–353 ms to 153 ms. The screenshots show the same in-game interaction and caption on the paired builds.
