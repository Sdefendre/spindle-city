import { percentile, round } from './planner-bench.mjs';

export const modes = ['control', 'original', 'indexed'];

// Six passes put each mode in each position twice for every request.
// Rotate the starting order across requests to avoid aligning one order
// with a particular part of the simulation.
export function schedule(count) {
  const orders = ['012', '021', '102', '120', '201', '210'];
  const rows = [];
  for (let pass = 0; pass < orders.length; pass++) {
    for (let i = 0; i < count; i++) {
      for (const k of orders[(pass + i) % orders.length]) rows.push({ mode: modes[k], i });
    }
  }
  return rows;
}

export function summarize(rows, names = modes) {
  const groups = names.map(mode => rows.filter(r => r.mode === mode));
  const threshold = round(1.5 * percentile(groups[0].map(r => r.interval), .5));
  const summary = {};
  for (const [j, samples] of groups.entries()) {
    const times = key => samples.map(s => s[key]);
    summary[names[j]] = {
      count: samples.length, routeMedian: percentile(times('route'), .5),
      routeP95: percentile(times('route'), .95), workP95: percentile(times('work'), .95),
      frameMedian: percentile(times('interval'), .5), frameP95: percentile(times('interval'), .95),
      long: samples.filter(r => r.interval > threshold).length,
      overBudget: samples.filter(r => r.interval > 1000 / 60).length,
    };
  }
  return { threshold, summary };
}
