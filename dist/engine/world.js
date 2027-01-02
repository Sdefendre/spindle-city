// Main-thread side of world streaming. Chunks arrive from a worker and are
// uploaded to the GPU a little at a time so frames stay even.
import { createHost } from './worldhost.js';

const WORKER = typeof __WORLD_WORKER__ === 'string' ? __WORLD_WORKER__ : null;

export function createWorld(renderer, { onLayout, onLabels }) {
  const pending = [];
  let worker = null, local = null, handle = null, idle = false, waiters = [], history = [], received = 0, failure = null;

  function receive(msg) {
    received++;
    if (msg.type === 'chunk') { pending.push(msg.chunk); idle = false; }
    else if (msg.type === 'drop') {
      const i = pending.findIndex((c) => c.key === msg.key);
      if (i >= 0) { pending.splice(i, 1); send({ type: 'ack' }); }
      renderer.dropChunk(msg.key);
    } else if (msg.type === 'layout') {
      for (const { key, props } of msg.patched) { const c = pending.find((q) => q.key === key); if (c) c.props = props; else renderer.setProps(key, props); }
      onLayout(msg); if (msg.water) renderer.setWater(msg.water);
    }
    else if (msg.type === 'idle') { idle = true; settle(); }
    else if (msg.type === 'error') {
      if (msg.stage === 'init') { failure = Error(msg.message); settle(); } else console.warn('World streaming:', msg.message);
    }
  }
  function settle() { const w = waiters; waiters = []; for (const [res, rej] of w) failure ? rej(failure) : res(); }
  function startLocal() {
    worker?.terminate(); worker = null;
    // Without workers, build in short slices between frames.
    local = createHost((m) => queueMicrotask(() => receive(m)), (fn) => setTimeout(fn, 4));
    handle = local;
    for (const m of history) local(m);
  }
  function send(msg) {
    if (msg.type !== 'ack') { if (msg.type === 'focus') history = history.filter((m) => m.type !== 'focus'); history.push(msg); idle = false; }
    handle(msg);
  }
  try {
    worker = new Worker(WORKER ? new URL(WORKER, document.baseURI) : new URL('./world-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => receive(e.data);
    worker.onerror = (e) => { e.preventDefault?.(); if (!received) startLocal(); };
    handle = (m) => worker.postMessage(m);
  } catch { startLocal(); }

  function flush(budget) {
    const end = performance.now() + budget;
    while (pending.length) {
      const c = pending.shift();
      renderer.addChunk(c);
      onLabels(c.labels);
      send({ type: 'ack' });
      if (performance.now() > end) break;
    }
  }
  let last = [1e9, 1e9, 0];
  return {
    // Resolves once every chunk within `radius` metres has been uploaded.
    async start(bytes, city, center, radius) {
      send({ type: 'init', bytes, city, center, radius });
      const timer = setInterval(() => flush(30), 8);
      try { await new Promise((res, rej) => waiters.push([res, rej])); flush(1e9); } finally { clearInterval(timer); }
    },
    addOuter(bytes, city) { send({ type: 'outer', bytes, city }); },
    update(x, z, radius) {
      flush(1.5);
      if (Math.hypot(x - last[0], z - last[1]) > 60 || radius !== last[2]) {
        last = [x, z, radius];
        send({ type: 'focus', x, z, radius, keep: radius + 700 });
      }
    },
    get settled() { return idle && !pending.length; },
  };
}
