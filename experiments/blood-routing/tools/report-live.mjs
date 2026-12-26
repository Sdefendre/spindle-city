// Recompute the tables from the saved samples. Keep each run's own control
// threshold even when pooling runs or selecting just the landmark queries.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { modes, schedule, summarize } from '../js/live-stats.mjs';
import { percentile } from '../js/planner-bench.mjs';

const data = JSON.parse(readFileSync(new URL('../results/phase4-m4.json', import.meta.url), 'utf8'));
const tables = [];
for (const city of ['fall-river', 'new-bedford']) {
  const runs = data.runs.filter(run => run.city === city);
  assert.equal(runs.length, 3);
  const rows = runs.flatMap(({ samples, threshold, replayCount, landmarks }) => {
    const jobs = schedule(replayCount + landmarks);
    for (const values of Object.values(samples)) assert.equal(values.length, jobs.length);
    const frames = jobs.map(({ mode, i }, j) => {
      const row = Object.fromEntries(Object.entries(samples).map(([k, values]) => [k, values[j]]));
      assert.equal(row.mode, mode);
      assert.equal(row.i, i);
      assert.ok(row.passes >= 2 && row.moving > 0);
      assert.ok(row.interval >= row.work && row.work >= row.route && row.route >= 0);
      return { ...row, threshold, landmark: i >= replayCount };
    });
    assert.equal(summarize(frames).threshold, threshold);
    return frames;
  });
  for (const group of ['all', 'replay', 'landmarks']) {
    const subset = rows.filter(r => group === 'all' || r.landmark === (group === 'landmarks'));
    const { summary } = summarize(subset);
    for (const mode of modes) {
      const long = subset.filter(r => r.mode === mode && r.interval > r.threshold).length;
      tables.push({ city, group, mode, ...summary[mode], long });
    }
  }
}
console.table(tables);
assert.equal(data.menu.matched, 7);
assert.equal(data.menu.restored, true);
for (const indexed of [false, true]) {
  const times = data.menu.samples.filter(r => r.i === 1 && r.indexed === indexed).map(r => r.ms);
  assert.equal(times.length, 4);
  console.log('City menu, second landmark', { indexed, medianMs: percentile(times, .5) });
}
