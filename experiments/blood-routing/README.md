# Blood routing experiment

Standalone pure directed weighted shortest-path kernel for [Blood v0.0.23](https://github.com/anomalyco/blood/tree/v0.0.23). It is an isolated experiment: nothing here is imported by the game, `dist/route-planner.js` is untouched, and the kernel is not for production routing, real-world vehicle guidance, or navigation.

## Files

- `routing.blood` — `namespace blood_routing` kernel exporting `Edge`, `ClosedEdge`, `Route`, and `shortest_path`.
- `routing_tests.blood` — executable Blood tests mirroring the fixture cases.
- `baseline.mjs` — JavaScript parity baseline implementing the same semantics.
- `parity.test.mjs` — Node tests for the JS baseline against the fixtures and its input validation.
- `fixtures/cases.json` — 23 synthetic fixture cases (`version: 1`) covering directed edges, closures, disconnected nodes, ties, parallel edges, self loops, and trivial start-equals-goal routes.
- `package.blood` — package manifest pinned to `toolchain: "0.0.23"`, with no dependencies or entry point.

## Kernel contract and limits

`shortest_path(edges, start, goal, closed_edges, closed_nodes) -> Option<Route>` returns:

- the minimum total `u64` distance over directed paths from `start` to `goal`;
- the lexicographically smallest node sequence among equal-cost paths, comparing node IDs by UTF-8 byte order;
- `.None` when the start or goal is closed, or when no directed path exists;
- a zero-distance `[start]` route when `start == goal` and neither endpoint is closed.

Caller preconditions and limits:

- Every edge weight must be positive. Blood's `u64` rejects negative and fractional weights at the type level but does **not** validate that a zero weight was avoided; the JS baseline rejects zero, negative, fractional, and non-safe-integer weights. Keep all inputs and accumulated costs within JavaScript's safe-integer range when comparing against the baseline.
- Node IDs must be non-empty strings for the JS baseline. Blood does not validate empty node IDs.
- `closed_edges` blocks only the named directed edge (`from -> to`), not its reverse. `closed_nodes` removes a node from use and also blocks `start == goal` when either endpoint is closed.
- Zero-weight edges and costs above `Number.MAX_SAFE_INTEGER` are outside the parity contract.
- Fixtures use synthetic ASCII node IDs; tie-breaking compares raw UTF-8 bytes, matching `Buffer.compare` in the JS baseline.

## JavaScript parity baseline

From the repository root:

```sh
node --test experiments/blood-routing/parity.test.mjs
node experiments/blood-routing/baseline.mjs
```

`baseline.mjs` exports `shortestPath`, `evaluateCase`, `loadFixtures`, and `runFixtures` when imported. Running it directly checks all fixture expectations and exits non-zero on any mismatch.

## Executable Blood checks

`routing_tests.blood` contains one `test "..."` per fixture case name. Each test builds the same directed edges and closures as `fixtures/cases.json` and calls the public `shortest_path` kernel, asserting either the expected distance and full node sequence or `.None`.

Blood v0.0.23 is pinned in `package.blood`. The local environment does not have `blood` installed, so these commands have not been run here; run them in a cloud/CI environment with Blood v0.0.23 available (and Clang 16+ if using native compilation as required by upstream Blood):

```sh
cd experiments/blood-routing
blood toolchain install 0.0.23
blood check
blood test
```

If the toolchain cannot be switched automatically in a non-interactive job, invoke the installed v0.0.23 binary directly or set `BLOOD_TOOLCHAIN=0.0.23`. Do not use `BLOOD_TOOLCHAIN_AUTO=1` without pre-installing 0.0.23.

## Verification status

Verified locally in this worktree:

- `node --test experiments/blood-routing/parity.test.mjs` — 4/4 tests passed.
- `node experiments/blood-routing/baseline.mjs` — 23/23 fixture cases passed.

Pending (blocked by missing local `blood` executable; do not install it automatically):

- `blood check` — compile/typecheck `routing.blood` and `routing_tests.blood`.
- `blood test` — execute the 23 Blood test cases and confirm parity with the fixtures.
