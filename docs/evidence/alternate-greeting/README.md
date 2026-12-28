# Give alternate NPC greetings the connection

Opening a conversation with a resident away from the starting sidewalk now requests the greeting and the replies the player selects. Starting a spoken line cancels unfinished approach downloads, and leaving or speaking again cancels the previous line. The starting resident still uses the clips warmed at startup. The recordings, captions and local reply selection come from the existing cast.

| Samira at 1.5 Mbps | Main | Candidate |
| --- | ---: | ---: |
| Desktop, opening chat to audible greeting | 1,403–1,418 ms | 298–309 ms |
| Desktop, typed reply when submitted immediately | 893–905 ms | 218–223 ms |
| Desktop, typed reply after waiting for the greeting to start | 14 ms | 217–224 ms |
| Desktop, opening chat to reply when starting to type after the greeting | 1,673–1,689 ms | 777–799 ms |
| Touch emulation, opening chat to audible greeting | 1,422 ms | 304 ms |
| Touch emulation, opening chat to reply when starting to type after the greeting | 1,727 ms | 823 ms |

The slower desktop reply after the greeting reflects the new network request for that selected clip. The earlier greeting makes the full interaction about 0.9 s shorter in that test. Typing immediately after opening the conversation also starts the reply sooner.

Each run approached the real Samira pedestrian, opened the game dialog and played the existing non-silent recordings in Chrome's running audio context. The fixture placed the player 9.2 map units along Samira's sidewalk before walking the last stretch with normal controls. It used the game's own encounter, dialogue UI and voice code. Network throttling began after the approach greeting and scenery had loaded with 50 ms simulated latency. Desktop used two alternating pairs, and touch used one pair.

The candidate sent no speculative topic requests. The selected food clip used one high-priority request. The captions and replies matched, and neither optional model was requested.

The paired images show Samira's typed food reply. The [gameplay clip](conversation.webm) shows the sidewalk approach and the dialog. The playback measurements come from the non-silent audio buffers verified during the test.
