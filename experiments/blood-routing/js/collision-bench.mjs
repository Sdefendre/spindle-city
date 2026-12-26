import { planRoadRoute, roadGraph } from '../../../dist/route-planner.js';
import { createRoutePlanner } from './route-adapter.mjs';
import { check, describe, frame, percentile, render, requests, round } from './planner-bench.mjs';
import { comparePoints, countPaths, profile, traceRoutes } from './collision-profile.mjs';
import { indexCollisions } from './collision-index.mjs';

const modes = ['js', 'jsIndexed', 'wasm', 'wasmIndexed'];

async function measure(name, geo, planner, wasm, ctx, progress, afterTiming) {
  progress(name + ' · Recording collision checks');
  const cases = requests(geo);
  const reference = cases.map(args => planRoadRoute(...args));
  const trace = traceRoutes(geo, cases);
  trace.routes.forEach((route, i) => check(route, reference[i], name + ' trace ' + i));

  const start = performance.now();
  const index = indexCollisions(geo);
  const setupMs = round(performance.now() - start);
  const variants = { original: geo.blocked, indexed: index.blocked };
  const probes = profile(trace, variants);
  const points = comparePoints(geo, index.blocked);
  // Patching a Canvas method can change how the browser optimizes later
  // calls. Finish both maps before collecting counts and checking each probe.
  afterTiming.push(() => {
    for (const [key, blocked] of Object.entries(variants)) {
      Object.assign(probes[key], countPaths(geo, blocked, trace));
    }
  });

  // Both planners use one shared graph. Swap the predicate only on our local
  // facade before each synchronous call, never on the game's geography.
  const view = { ...geo };
  roadGraph(view);
  const before = planner.stats;
  planner.prepare(view);
  const plans = {
    js: planRoadRoute, jsIndexed: planRoadRoute,
    wasm: planner.planRoadRoute, wasmIndexed: planner.planRoadRoute,
  };
  const samples = {};
  for (const mode of modes) {
    view.blocked = mode.endsWith('Indexed') ? index.blocked : geo.blocked;
    samples[mode] = { elapsed: [], gaps: [] };
    for (const [i, [, ...args]] of cases.entries()) {
      check(plans[mode](view, ...args), reference[i], name + ' warmup ' + mode + ' ' + i);
    }
  }
  const warmBytes = wasm.memory.buffer.byteLength;
  progress(name + ' · Control frames');
  const idle = [];
  for (const route of reference) {
    const t = await frame();
    render(ctx, geo, route, 8);
    idle.push((await frame()) - t);
  }
  const control = percentile(idle, .5);
  const threshold = control * 1.5;
  // Balanced order: each strategy runs once in each position per case.
  // Across four passes every ordered pair is also adjacent exactly once.
  for (let pass = 0; pass < 4; pass++) {
    progress(name + ' · Collision replay ' + (pass + 1) + ' of 4');
    for (const [i, [, ...args]] of cases.entries()) {
      for (const offset of [0, 1, 3, 2]) {
        const mode = modes[(pass + i + offset) % 4];
        const plan = plans[mode];
        view.blocked = mode.endsWith('Indexed') ? index.blocked : geo.blocked;
        const t = await frame();
        const begin = performance.now();
        const result = plan(view, ...args);
        const elapsed = performance.now() - begin;
        render(ctx, geo, result, 8);
        const gap = (await frame()) - t;
        check(result, reference[i], name + ' ' + mode + ' ' + i);
        samples[mode].elapsed.push(elapsed);
        samples[mode].gaps.push(gap);
      }
    }
  }
  const stats = planner.stats;
  if (stats.fallbacks || stats.uploads !== before.uploads + 1) throw new Error('Fallback or unexpected upload');
  const results = {};
  for (const mode of modes) {
    const { elapsed, gaps } = samples[mode];
    results[mode] = describe(elapsed, gaps, threshold);
  }
  return {
    name, queries: cases.length, found: reference.filter(Boolean).length,
    walking: reference.filter(r => r?.walk !== undefined).length,
    setupMs, index: index.stats, points, probes, control, threshold,
    memory: { warmBytes, finalBytes: wasm.memory.buffer.byteLength, graphBytes: stats.bytes },
    uploads: stats.uploads - before.uploads, fallbacks: stats.fallbacks,
    ...results,
  };
}

export async function collisionBenchmark(canvas, progress) {
  const ctx = canvas.getContext('2d');
  const bytes = await (await fetch('/routing.wasm')).arrayBuffer();
  const { instance: { exports: wasm } } = await WebAssembly.instantiate(bytes);
  wasm.__wasm_call_ctors?.();
  const planner = createRoutePlanner({ wasm });
  const maps = [];
  const afterTiming = [];
  try {
    maps.push(await measure('City map', window.Geo, planner, wasm, ctx, progress, afterTiming));
    const second = window.createGeography(window.NEW_BEDFORD_DATA);
    maps.push(await measure('New Bedford', second, planner, wasm, ctx, progress, afterTiming));
  } finally {
    planner.dispose();
  }
  progress('Checking individual probes and counting Canvas calls');
  for (const collect of afterTiming) collect();
  return { browser: navigator.userAgent, maps, modes, retainedGraphBytes: planner.stats.bytes };
}
