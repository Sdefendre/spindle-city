// Rebuild the summary from every sample, preserving per-run thresholds.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { modes, scheduleDrive } from '../js/endurance.mjs';
import { summarize } from '../js/live-stats.mjs';

const drives = JSON.parse(readFileSync(new URL('../results/phase6-m4.json', import.meta.url), 'utf8'));
const jobs = scheduleDrive();
const rows = [];
const expectedVersions = [
  '4d643006fc764ac481b82004d701f4f3a4dc84b9',
  '3061254c9e0ddce8b4dc50a2e777b907787701b1',
];
for (const drive of drives) {
  const { samples, threshold, resets } = drive;
  assert.deepEqual(drive.versions, expectedVersions);
  assert.equal(drive.quality, 'high');
  assert.equal(drive.renderer, 'Apple M4');
  assert.deepEqual(drive.buffer, [960, 540]);
  assert.ok(drive.seconds >= 45 && drive.distance >= 100 && drive.left + drive.right > 0);
  assert.equal(resets.length, 10);
  resets.forEach((event, i) => {
    const span = drive.city === 'fall-river' && drive.origin === 2 ? 8 : 2;
    if (i) assert.equal(event.i === resets[i - 1].i, i % span !== 0);
  });
  for (const column of Object.values(samples)) assert.equal(column.length, jobs.length);
  const group = jobs.map(({ i, mode }, j) => {
    const row = Object.fromEntries(Object.entries(samples).map(([k, col]) => [k, col[j]]));
    assert.equal(row.i, i);
    assert.equal(row.mode, mode);
    assert.ok(row.moving > 0 && row.passes >= 2);
    assert.ok(row.interval >= row.work && row.work >= row.route && row.route >= 0);
    return { ...row, city: drive.city, threshold };
  });
  assert.equal(summarize(group, modes).threshold, threshold);
  rows.push(...group);
}
const tables = [];
for (const city of ['fall-river', 'new-bedford']) {
  const starts = drives.filter(d => d.city === city).map(d => d.origin);
  assert.deepEqual(starts.sort(), [0, 1, 2]);
  const records = rows.filter(r => r.city === city);
  const { summary } = summarize(records, modes);
  for (const mode of modes) {
    const long = records.filter(r => r.mode === mode && r.interval > r.threshold).length;
    tables.push({ city, mode, ...summary[mode], long });
  }
}
console.table(drives.map(({ city, origin, seconds, distance, left, right, still, frames }) =>
  ({ city, origin, seconds, distance, left, right, still, frames })));
console.table(tables);
