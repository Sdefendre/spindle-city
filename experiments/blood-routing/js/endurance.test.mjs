import test from 'node:test';
import assert from 'node:assert/strict';
import { modes, pickGoal, scheduleDrive, trackDrive } from './endurance.mjs';
import { snapshot } from './moving-bench.mjs';
import { summarize } from './live-stats.mjs';

test('each landmark has balanced positions and neighbors for all five modes', () => {
  const jobs = scheduleDrive();
  assert.equal(jobs.length, 350);
  assert.equal(new Set(jobs.map(job => job.pair)).size, 70);
  for (let i = 0; i < 7; i++) {
    const positions = new Map(), neighbors = new Map();
    const add = (map, key) => map.set(key, (map.get(key) || 0) + 1);
    const group = jobs.filter(job => job.i === i);
    for (let j = 0; j < group.length; j += modes.length) {
      const block = group.slice(j, j + modes.length);
      assert.deepEqual(new Set(block.map(job => job.mode)), new Set(modes));
      block.forEach((job, k) => {
        assert.deepEqual(snapshot(job, { x: j + k, y: i }), { x: j, y: i });
        add(positions, job.mode + k);
        if (k) add(neighbors, block[k - 1].mode + ':' + job.mode);
      });
    }
    assert.equal(positions.size, 25);
    assert.equal(neighbors.size, 20);
    for (const count of [...positions.values(), ...neighbors.values()]) assert.equal(count, 2);
  }
});

test('turns require movement and ignore stops and reversals', () => {
  const tracker = trackDrive({ x: 0, y: 0 });
  const p = { x: 0, y: 0 };
  for (const [dx, dy] of [[1, 0], [0, 1], [0, 0], [1, 0], [-1, 0]]) {
    for (let n = 0; n < 16; n++) {
      p.x += dx;
      p.y += dy;
      tracker.step(p);
    }
  }
  assert.deepEqual(tracker.stats(), { distance: 64, left: 1, right: 1, still: 16, frames: 80 });
  assert.throws(() => tracker.step({ x: 50, y: 100 }), /displacement/);
});

test('rerouting prefers a reachable bend and changes goal on the next leg', () => {
  const a = { x: 0, y: 0 }, b = { x: 20, y: 0 }, c = { x: 20, y: 125 };
  const routes = [null, { distance: 200, points: [a, b] }, { distance: 145, points: [a, b, c] }];
  assert.equal(pickGoal(routes, -1), 2);
  assert.equal(pickGoal(routes, 2), 1);
  assert.throws(() => pickGoal([null], -1), /destination/);
});

test('base and PR timing use the same control clock', () => {
  const rows = modes.map(mode => ({ mode, route: 1, work: 3, interval: mode === 'base' ? 16 : 10 }));
  const { summary } = summarize(rows, modes);
  assert.equal(summary.base.long, 1);
  assert.equal(summary.pr.long, 0);
});
