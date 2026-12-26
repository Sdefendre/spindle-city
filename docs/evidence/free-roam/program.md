# Spindle City experiments

Adapted from [Andrej Karpathy’s autoresearch program](https://github.com/karpathy/autoresearch/blob/master/program.md). The editable subject here is game code. Keep the benchmark fixed across candidates. Record a hypothesis, measure, compare with the current baseline, and keep a change only if it improves the target without a meaningful regression in playability, visuals or other measured costs.

1. Start an isolated branch at the deployed main revision. Check for overlapping runs. In separate worktrees, serve baseline and candidate with `python3 -m http.server 8767 -d dist --bind 127.0.0.1` and port 8765 respectively.
2. With Playwright available to Node, run `node scripts/benchmark-roam.cjs http://127.0.0.1:8767`, then 8765 twice, then 8767. Set `BROWSER_PATH` if Chrome for Testing is outside the default paths. Run sequentially with no competing tests. Use the same machine, viewport, quality and browser.
3. Compare startup, median and p95 frame time, long frames over 33.34 ms, failures and map paints. The observer counts one arrow rotation per minimap paint. It excludes the dashboard. Check the street map and outside view still update. Review the rendered result on desktop and touch before keeping a visual change.
4. Log both outcomes in [results.tsv](results.tsv). Discard regressions in the experiment worktree. A trial with missing samples, page errors or failed assets cannot win. Run the complete Node 22 suite, include real screenshots and a clip, and review CI and comments before merging a winning revision. Match the published Pages commit and test Boston and the changed interaction on the public site.

## First round

The fixed Boston run used Chromium on an Apple M4 Pro with Metal, 1280 × 800, a five-second warm-up and three 3.5-second samples. The free-roam candidate removed hidden minimap work without changing median frame time. Startup took 154–254 ms longer on these two paired runs. The comparison covers the whole free-roam build at that stage, so it does not isolate the cause of the startup difference. These timings do not predict performance on a phone. Dialogue and audio were verified separately from the muted driving benchmark.

A separate playback check tested the greeting, opening line, topic, custom reply and leaving. Scripted lines use 24 kHz mono MP3s at 56 kbps. Only free chat requests model files. Voice generation and text inference run off the main thread. This project uses the experiment procedure, without the autoresearch GPU training workload.
