import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseStarts, snapshot } from './moving-bench.mjs';
import { schedule } from './live-stats.mjs';

function street(x, cost = 100, type = 'residential', name = 'test') {
  return { x, y: 0, edges: [{ to: { x: x + cost, y: 0 }, cost, road: { type, name } }] };
}

test('starts are directed, distinct, separated and independent of timing', () => {
  const graph = [street(0, 79), street(1, 100, 'motorway'), street(2, 90, 'primary', ''),
    street(3), street(4), street(40), street(654), street(1350)];
  const spawn = { x: 16, y: 0 };
  const places = [spawn, { x: 1370, y: 0 }];
  const clear = p => p.x !== 19;
  const starts = chooseStarts(graph, spawn, places, clear);
  assert.deepEqual(starts.map(p => p.x), [20, 670, 1366]);
  assert.deepEqual(starts.map(p => p.slot), [1, 3, 4]);
  assert.ok(starts.every(p => p.heading === Math.PI / 2));
  assert.deepEqual(chooseStarts(graph, spawn, places, clear), starts);
  assert.throws(() => chooseStarts(graph, spawn, places, () => false), /Insufficient/);
});

test('every order pairs the same copied position with both planners and the control', () => {
  const jobs = schedule(7);
  const player = { x: 0, y: 0 };
  const starts = new Set();
  for (let j = 0; j < jobs.length; j += 3) {
    const pair = {};
    const expected = { ...player };
    for (const job of jobs.slice(j, j + 3)) {
      const start = snapshot({ ...job, pair }, player);
      assert.deepEqual(start, expected);
      starts.add(start);
      player.x++;
      player.y += 2;
    }
  }
  assert.equal(starts.size, 42);
});
