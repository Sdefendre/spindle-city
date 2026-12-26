// Run with node tools/report-moving.mjs to audit the saved moving-car trials.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { modes, schedule, summarize } from '../js/live-stats.mjs';

const runs = JSON.parse(readFileSync(new URL('../results/phase5-m4.json', import.meta.url), 'utf8'));
const jobs = schedule(7);
const tiers = ['mobile', 'balanced', 'high'];
assert.equal(runs.length, 18);
for (const run of runs) {
  const { samples, offsets, quality } = run;
  assert.equal(offsets.length, 42);
  assert.ok(offsets.every((x, i) => x > (offsets[i - 1] ?? 0)));
  assert.ok(run.distance > offsets.at(-1) && run.distance <= 48);
  assert.equal(run.renderer, 'Apple M4');
  assert.deepEqual(run.buffer, [960, 540]);
  for (const values of Object.values(samples)) assert.equal(values.length, jobs.length);
  run.rows = jobs.map(({ i, mode }, j) => {
    const row = Object.fromEntries(Object.entries(samples).map(([k, values]) => [k, values[j]]));
    assert.equal(row.i, i);
    assert.equal(row.mode, mode);
    assert.ok(row.passes >= (quality === 'mobile' ? 1 : 2) && row.moving > 0 && row.travel > 0);
    assert.ok(row.interval >= row.work && row.work >= row.route && row.route >= 0);
    return { ...row, threshold: run.threshold };
  });
  assert.equal(summarize(run.rows).threshold, run.threshold);
}

const tables = [];
for (const city of ['fall-river', 'new-bedford']) {
  const maps = runs.filter(r => r.city === city);
  assert.equal(new Set(maps.map(r => r.slot)).size, 3);
  for (const origin of [0, 1, 2]) {
    const starts = maps.filter(r => r.origin === origin);
    assert.deepEqual(starts.map(r => r.quality).sort(), [...tiers].sort());
    assert.equal(new Set(starts.map(r => r.slot)).size, 1);
  }
  for (const group of [...tiers, 'all']) {
    const rows = maps.filter(r => group === 'all' || group === r.quality).flatMap(r => r.rows);
    const { summary } = summarize(rows);
    for (const mode of modes) {
      // Each run keeps its own control threshold during pooling.
      const long = rows.filter(s => s.mode === mode && s.interval > s.threshold).length;
      tables.push({ city, group, mode, ...summary[mode], long });
    }
  }
}
console.table(tables);
