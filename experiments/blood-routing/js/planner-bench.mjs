import { planRoadRoute, roadGraph } from '../../../dist/route-planner.js';
import { assistedMotion, routeCue } from '../../../dist/route-guide.js';
import { createRoutePlanner } from './route-adapter.mjs';

const PASSES = 4;
// The browser's presentation timestamp may precede callback entry. Measure
// elapsed wall time from one callback to the next on the same clock as search.
function frame() {
  return new Promise((resolve, reject) => {
    const id = requestAnimationFrame(() => {
      const now = performance.now();
      clearTimeout(timer);
      if (document.hidden) reject(new Error('Keep the benchmark visible during the run'));
      else resolve(now);
    });
    const timer = setTimeout(() => {
      cancelAnimationFrame(id);
      reject(new Error('Animation frames stalled. Bring this tab to the foreground and rerun.'));
    }, 2500);
  });
}
const round = value => Math.round(value * 1000) / 1000;
const heap = () => performance.memory?.usedJSHeapSize ?? null;

function percentile(values, fraction) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length / 2;
  if (fraction === .5 && Number.isInteger(mid)) return round((sorted[mid - 1] + sorted[mid]) / 2);
  return round(sorted[Math.ceil(sorted.length * fraction) - 1]);
}

// Deterministic anchors on the actual game roads. Mix longer trips with
// nearby approaches, plus a direct segment and a deliberately distant goal.
function requests(geo) {
  const roads = geo.driving;
  const point = (i, t) => {
    const { x, y } = geo.routePoint(roads[i % roads.length], t);
    return { x, y };
  };
  const list = Array.from({ length: 16 }, (_, i) => {
    const index = 7 + i * 197;
    const start = point(index, .27);
    const approach = i % 2 === 1;
    let end = point(43 + i * 353, .66);
    if (i === 0) end = point(index, .3);
    if (i === 14) end = { x: -500, y: -500 };
    if (approach) {
      for (let j = 0; j < roads.length; j++) {
        const p = point(43 + i * 353 + j, .66);
        const gap = Math.hypot(start.x - p.x, start.y - p.y);
        if (gap >= 220 && gap <= 850) {
          end = { x: p.x + 23, y: p.y - 16 };
          break;
        }
      }
    }
    return [geo, start, end, { approach }];
  });
  // Explicit off-street goals. Pick by geometry alone before either planner
  // runs. Start on the nearest road so the approach and walk are exercised.
  for (let i = 0; i < roads.length && list.length < 20; i++) {
    const p = point(i * 127, .7);
    const end = { x: p.x + 55, y: p.y + 45 };
    const near = geo.nearestRoad(end.x, end.y, true);
    if (!near.r || near.distance < 32 || near.distance > 100 || /^(motorway|trunk)/.test(near.r.type)) continue;
    const { x, y } = geo.routePoint(near.r, .13);
    list.push([geo, { x, y }, end, { approach: true }]);
  }
  if (list.length !== 20) throw new Error('Missing off-street approach cases');
  return list;
}

function check(actual, expected, label) {
  if (actual === null && expected === null) return;
  if (!actual || !expected || actual.distance !== expected.distance || actual.walk !== expected.walk ||
      actual.points.length !== expected.points.length ||
      actual.points.some((p, i) => p.x !== expected.points[i].x || p.y !== expected.points[i].y)) {
    throw new Error('Full route mismatch at ' + label);
  }
}

// A bounded simulation, not the full game loop. Use the game's pre-rendered
// map and guidance/motion functions. Each request starts a new short replay.
function render(ctx, geo, route, tick) {
  const { width, height } = ctx.canvas;
  const scale = Math.min(width / geo.W, height / geo.H);
  ctx.fillStyle = '#202929';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(geo.map, 0, 0, geo.W * scale, geo.H * scale);
  if (!route || route.points.length < 2) return;
  ctx.beginPath();
  for (const p of route.points) ctx.lineTo(p.x * scale, p.y * scale);
  ctx.strokeStyle = '#ffdf52';
  ctx.lineWidth = 2;
  ctx.stroke();
  const player = { ...route.points[0] };
  const state = { ...route, index: 1 };
  let speed = 5;
  for (let i = 0; i < tick && state.index < state.points.length; i++) {
    const goal = state.points[state.index];
    if (Math.hypot(goal.x - player.x, goal.y - player.y) < .35) {
      state.index++;
      continue;
    }
    const delta = assistedMotion(state, player, speed, 1 / 60);
    player.x += delta.x;
    player.y += delta.y;
    speed = delta.velocity;
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(player.x * scale, player.y * scale, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '16px system-ui';
  ctx.fillText('Spindle City  /  simulated route', 260, 120);
  ctx.fillText(routeCue(state, player, 'km/h'), 260, 154);
}

function describe(samples, frames, threshold) {
  return {
    median: percentile(samples, .5), p95: percentile(samples, .95), max: round(Math.max(...samples)),
    frameP95: percentile(frames, .95), longFrames: frames.filter(t => t > threshold).length,
    samples: samples.map(round), frames: frames.map(round),
  };
}

async function measure(name, geo, planner, wasm, ctx, progress) {
  progress(name + ' · Preparing graph and checking routes');
  const cases = requests(geo);
  const start = performance.now();
  const graph = roadGraph(geo);
  const built = performance.now();
  const initial = wasm.memory.buffer.byteLength;
  const before = planner.stats;
  planner.prepare(geo);
  const uploaded = performance.now();
  const reference = cases.map(args => planRoadRoute(...args));
  let graphEdges = 0;
  cases.forEach((args, i) => {
    const { backend, route, edges } = planner.planDetailed(...args);
    if (backend !== 'wasm') throw new Error('Unexpected JS fallback: ' + planner.stats.error);
    check(route, reference[i], name + ' ' + i);
    if (edges.length !== (route ? route.points.length - 1 : 0)) throw new Error('Edge count mismatch');
    graphEdges += edges.filter(edge => edge.id !== null).length;
  });
  const retryAttempts = planner.stats.attempts - before.attempts - cases.length;
  const warm = wasm.memory.buffer.byteLength;
  const walking = reference.filter(r => r?.walk !== undefined).length;
  if (!walking || !graphEdges) throw new Error('Expected walking and graph segments on ' + name);
  const idle = [], js = [], wasmTimes = [], jsFrames = [], wasmFrames = [];
  progress(name + ' · Measuring frame cadence');
  for (let i = 0; i < reference.length; i++) {
    const t = await frame();
    render(ctx, geo, reference[i], 8);
    idle.push((await frame()) - t);
  }
  const interval = percentile(idle, .5);
  const heapStart = heap();
  // Every route is run by both implementations. Reverse their order each pass.
  for (let pass = 0; pass < PASSES; pass++) {
    progress(name + ' · Replay ' + (pass + 1) + ' of ' + PASSES);
    for (const [i, args] of cases.entries()) {
      for (const useWasm of ((pass + i) % 2 ? [true, false] : [false, true])) {
        const t = await frame();
        const begin = performance.now();
        const result = useWasm ? planner.planRoadRoute(...args) : planRoadRoute(...args);
        const elapsed = performance.now() - begin;
        render(ctx, geo, result, 8);
        const gap = (await frame()) - t;
        check(result, reference[i], name + ' ' + i);
        (useWasm ? wasmTimes : js).push(elapsed);
        (useWasm ? wasmFrames : jsFrames).push(gap);
      }
    }
  }
  const heapEnd = heap();
  const stats = planner.stats;
  if (stats.fallbacks || stats.uploads !== before.uploads + 1) throw new Error('Fallback or unexpected graph upload');
  const threshold = 1.5 * interval;
  return {
    name, nodes: graph.size, queries: cases.length, timedPerPlanner: js.length,
    found: reference.filter(Boolean).length, walking,
    retryAttempts, graphEdges, graphMs: round(built - start), setupMs: round(uploaded - built),
    searches: stats.searches - before.searches, uploads: stats.uploads - before.uploads, fallbacks: stats.fallbacks,
    memory: { graphAndScratch: stats.bytes, initial, warm, final: wasm.memory.buffer.byteLength,
      pageHeapBefore: heapStart, pageHeapAfter: heapEnd },
    idleFrameMs: interval, idleP95: percentile(idle, .95), longFrameThreshold: threshold,
    js: describe(js, jsFrames, threshold), wasm: describe(wasmTimes, wasmFrames, threshold),
  };
}

export async function benchmark(canvas, progress) {
  const ctx = canvas.getContext('2d');
  const bytes = await (await fetch('/routing.wasm')).arrayBuffer();
  const start = performance.now();
  const { instance: { exports: wasm } } = await WebAssembly.instantiate(bytes);
  wasm.__wasm_call_ctors?.();
  const instantiateMs = round(performance.now() - start);
  const planner = createRoutePlanner({ wasm });
  const maps = [];
  try {
    maps.push(await measure('City map', window.Geo, planner, wasm, ctx, progress));
    const second = window.createGeography(window.NEW_BEDFORD_DATA);
    maps.push(await measure('New Bedford', second, planner, wasm, ctx, progress));
  } finally {
    planner.dispose();
  }
  return { browser: navigator.userAgent, moduleBytes: bytes.byteLength, instantiateMs, maps,
    retainedGraphBytes: planner.stats.bytes, linearMemoryAfterRelease: wasm.memory.buffer.byteLength };
}

// Phase 3 keeps the same routes, oracle, frame clock and rendering workload.
export { check, describe, frame, percentile, render, requests, round };
