# Spindle City experiments

Adapted from [Andrej Karpathy’s autoresearch program](https://github.com/karpathy/autoresearch/blob/master/program.md). The editable subject here is game code. Keep the benchmark fixed across candidates. Record a hypothesis, measure, compare with the current baseline, and keep a change only if it improves the target without a meaningful regression in playability, visuals or other measured costs.

1. Start an isolated branch at the deployed main revision. Check for overlapping runs. In separate worktrees, serve baseline and candidate with `python3 -m http.server 8767 -d dist --bind 127.0.0.1` and port 8765 respectively.
2. With Playwright available to Node, run `node scripts/benchmark-roam.cjs http://127.0.0.1:8767`, then 8765 twice, then 8767. Set `BROWSER_PATH` if Chrome for Testing is outside the default paths. Run sequentially with no competing tests. Use the same machine, viewport, quality and browser.
3. Compare startup, median and p95 frame time, long frames over 33.34 ms, failures and map paints. The observer counts one arrow rotation per minimap paint. It excludes the dashboard. Check the street map and outside view still update. Review the rendered result on desktop and touch before keeping a visual change.
4. Log both outcomes in [results.tsv](results.tsv). Discard regressions in the experiment worktree. A trial with missing samples, page errors or failed assets cannot win. Run the complete Node 22 suite, include real screenshots and a clip, and review CI and comments before merging a winning revision. Match the published Pages commit and test Boston and the changed interaction on the public site.

## First round

The fixed Boston run used Chromium on an Apple M4 Pro with Metal, 1280 × 800, a five-second warm-up and three 3.5-second samples. The free-roam candidate removed hidden minimap work without changing median frame time. Startup took 154–254 ms longer on these two paired runs. The comparison covers the whole free-roam build at that stage, so it does not isolate the cause of the startup difference. These timings do not predict performance on a phone. Dialogue and audio were verified separately from the muted driving benchmark.

A separate playback check tested the greeting, opening line, topic, custom reply and leaving. Scripted lines use 24 kHz mono MP3s at 56 kbps. Only free chat requests model files. Voice generation and text inference run off the main thread. This project uses the experiment procedure, without the autoresearch GPU training workload.

## Slow audio experiment

Cold, competing downloads delayed a greeting until the resident had walked away. In a fresh 1280 × 800 Chromium context with the service worker blocked, Playwright delayed each voice MP3 request for five seconds before continuing it to a local server. Sound was on. Walk from the Boston spawn to Avery, wait for each line to finish, press T, then select the first topic. Compare the talk prompt becoming visible, T and the topic click with Web Audio source starts. The three paired measurements in the log are single observations under this artificial delay. They are not estimates for public networks.

Keep the speculative opening pair (44,994 bytes in Boston) with the map download. Only request the three topic responses when a conversation opens with sound on. Check the speaker again at spawn. The comparison excludes one run with an active service worker that bypassed the delay. A separate real-time [recording](../greetings/talk.mp4) includes the game mix without an artificial delay.

## Speaker detail and audio timing

During a cold public run the opening pair played promptly but the three possible responses were still queued after a minute. The pedestrian also kept the simplified mesh throughout the conversation. Compare the same route again with three additional seconds on the Boston map, 9.4 seconds on each GLB and five seconds on each voice request. Delay requests concurrently, with the service worker blocked. Launch from a fresh Chromium context in each case. The player and first walker use the same files in both trials. The player appeared once in the request log and so did the walker. Initial transfer time is measured from the navigation harness start. These single runs measure queueing, not connection speed. The new version fetches all five starter lines (128,865 bytes in Boston) with sound on. The other 23 people still fetch topics on demand.

For each of the three detailed MakeHuman models, inspect the neutral, half and full mouth positions at close range, then restore neutral. The two lips overlap on the source meshes. Moving all vertices below a height threshold stretches the upper lip. Separate the overlapping loops before blending into the jaw. The final pose follows energy from the active Web Audio line, including generated answers. It has no phoneme recognition. The four smaller crowd models keep the existing head and body gestures. [Local Boston recording with game audio](../expressions/talk.mp4).

## Cold start and immediate spoken replies

Serve the previous raw release and the [staged Pages build](../../../CONTRIBUTING.md#preview-the-pages-release) with the same HTTP server, with gzip for HTML, CSS and JavaScript. Run `node scripts/benchmark-start.cjs http://127.0.0.1:8767/ http://127.0.0.1:8768/` with Playwright and Chrome for Testing. This experiment uses separate browser profiles on an Apple M4 Pro with Metal, 1280 × 800, 10 Mbps download and 50 ms latency. The first timestamp is taken when the first render enables the controls. The second includes the browser clicking Start on foot and observing the playing state. Both allow artwork to keep streaming.

In a separate run under the same network settings, walk up to Avery in Boston, listen to the greeting, open the conversation, choose the first topic, then type “What's your name?” and “Where can I get coffee?” Wait for each line to end. Check Web Audio source starts, audio levels and captions, and verify that neither model runtime loads. Time each answer from starting the Ask click until the test observes playback. These measurements apply to the opening resident's prepared lines. They exclude the optional generative model and device output latency. Review the [gameplay clip](../instant/talk.mp4) and check the mobile dialog as well.

## Compact Boston paths

The slowest part of several public cold starts was the Boston map. Compare two staged
[Pages builds](../../../CONTRIBUTING.md#preview-the-pages-release) with gzip enabled for both.
Run `START_MBPS=1.5 node scripts/benchmark-start.cjs http://127.0.0.1:8767/ http://127.0.0.1:8768/`
and repeat at the default 10 Mbps. Keep the same ABBA order, fresh profiles and 50 ms latency.
The table in [results.tsv](results.tsv) lists each build's samples in execution order.

A separate 1 Mbps test opened Boston, clicked or tapped Start on foot as soon as possible,
then held W after a 450 ms pause. It observed the first non-silent Web Audio greeting and
checked that neither optional model was requested. The screenshots were requested at the
same offset (6.94 seconds). A busy renderer can delay capture until it presents another
frame, so use the measured timestamps for timing comparisons. The [clip](../compact-boston/walk.mp4)
shows the staged game without network throttling, including the dialogue and map controls.

The compact script restores all five geometry layers before building geography. Compare the
entire decoded map against the source, including metadata and point order. If a stale page
requests a retired script, the normal map remains available. Also check a malformed response
in a local browser test, both other cities, and two returns after service worker activation.
