import test from 'node:test';
import assert from 'node:assert/strict';
import { modes, schedule, summarize } from './live-stats.mjs';

test('every case gets all six orderings of the same three modes', () => {
  const jobs = schedule(27);
  assert.equal(jobs.length, 6 * 27 * 3);
  for (let i = 0; i < 27; i++) {
    const orders = new Set();
    for (let pass = 0; pass < 6; pass++) {
      const offset = (pass * 27 + i) * 3;
      const block = jobs.slice(offset, offset + 3);
      assert.ok(block.every(job => job.i === i));
      assert.deepEqual(new Set(block.map(job => job.mode)), new Set(modes));
      orders.add(block.map(job => job.mode).join(','));
    }
    assert.equal(orders.size, 6);
  }
});

test('control cadence and the 60 Hz budget are separate strict thresholds', () => {
  const rows = modes.flatMap(mode => Array.from({ length: 20 }, (_, i) => ({
    mode, route: mode === 'control' ? 0 : i + 1, work: i + 2,
    interval: mode === 'control' ? 8 : [12, 12.005, 16.665, 16.67][i] ?? 10,
  })));
  const { threshold, summary } = summarize(rows);
  assert.equal(threshold, 12);
  assert.equal(summary.control.long, 0);
  assert.equal(summary.original.long, 3);
  assert.equal(summary.indexed.overBudget, 1);
  assert.equal(summary.original.routeMedian, 10.5);
  assert.equal(summary.original.routeP95, 19);
  assert.equal(summary.indexed.frameP95, 16.665);
});
