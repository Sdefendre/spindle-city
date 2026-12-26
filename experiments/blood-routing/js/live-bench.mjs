import { planRoadRoute, roadGraph } from '../../../dist/route-planner.js';
import { indexCollisions } from './collision-index.mjs';
import { requests, check, round } from './planner-bench.mjs';
import { schedule, summarize } from './live-stats.mjs';
import { prepareMoving, snapshot } from './moving-bench.mjs';
import { prepareDrive } from './endurance.mjs';

function prepare({ Geo: geo, player, places }) {
  const cases = requests(geo);
  const replayCount = cases.length;
  // Take the same inputs as the game's destination preview. Freeze the
  // start so both strategies see identical endpoints throughout the run.
  const start = { x: player.x, y: player.y };
  for (const place of places) cases.push([geo, start, place, { approach: true }]);
  if (!places.length) throw new Error('Game did not load any landmarks');
  const reference = cases.map(args => planRoadRoute(...args));
  const begin = performance.now();
  const index = indexCollisions(geo);
  const setupMs = round(performance.now() - begin);
  const view = { ...geo };
  roadGraph(view);
  const jobs = schedule(cases.length).map(({ mode, i }) => {
    const [, start, end, options] = cases[i];
    return { mode, i, start, end, options };
  });
  function run({ mode, start, end, options }) {
    view.blocked = mode === 'indexed' ? index.blocked : geo.blocked;
    return planRoadRoute(view, start, end, options);
  }
  for (const job of jobs.slice(0, cases.length * 3)) {
    if (job.mode !== 'control') check(run(job), reference[job.i], 'warmup ' + job.i);
  }
  return { run, reference, jobs, setupMs, bytes: index.stats.bytes, replayCount };
}

export function wrapGameFrame(frame, game, renderer, clock, trial) {
  const gl = renderer.getContext();
  const info = renderer.info.render;
  const rows = [];
  let warm = 0, startedAt, bench, pending, departure;
  const tier = trial?.quality ?? 'balanced';
  const positions = new Map();
  const canvas = renderer.domElement;

  function validate() {
    if (document.hidden || game.paused || game.mapOpen || !game.started || !game.vehicle || !game.cockpit ||
        game.quality !== tier || gl.isContextLost()) throw new Error('Game state changed during replay');
  }

  function sample(t, job, begin) {
    const { mode, i } = job;
    const { x, y } = game.player;
    if (trial) snapshot(job, game.player);
    positions.clear();
    for (const car of game.cars) {
      if (car !== game.vehicle && !car.parked && car.route) positions.set(car, car.pos);
    }
    const phase = clock(), renders = info.frame;
    const start = performance.now();
    const result = mode === 'control' ? null : bench.run(job);
    const planned = performance.now();
    frame(t);
    const end = performance.now();
    let moving = 0;
    for (const [car, pos] of positions) {
      if (Number.isFinite(car.pos) && car.pos !== pos) moving++;
    }
    if (clock() <= phase || info.frame - renders < (tier === 'mobile' ? 1 : 2) || !info.calls || !moving) {
      throw new Error('Missing simulation, WebGL draws or moving traffic at frame ' + rows.length);
    }
    pending = {
      begin, result, mode, i, moving, passes: info.frame - renders,
      route: mode === 'control' ? 0 : round(planned - start), work: round(end - start),
    };
    if (trial) {
      const travel = Math.hypot(game.player.x - x, game.player.y - y);
      if (!trial.endurance && (!(travel > 0 && game.vehicle.velocity > 0) || game.vehicle.drive.collision)) {
        throw new Error('Player stopped or collided at sample ' + rows.length);
      }
      pending.travel = round(travel);
    }
  }

  function tick(t) {
    const now = performance.now();
    if (startedAt === undefined) {
      if (game.started) throw new Error('Unexpected manual start');
      if (game.extras && game.missions && game.wanted && !document.getElementById('play').disabled) {
        document.getElementById('play').click();
        startedAt = now;
        parent.progress('Warming up 3D graphics and traffic…');
      }
      return frame(t);
    }
    validate();
    if (warm++ < 120 || now - startedAt < 2000) return frame(t);
    if (!bench) {
      bench = trial?.endurance ? prepareDrive(game, trial) : trial ? prepareMoving(game, trial) : prepare(game);
      departure = clock();
      parent.progress('Comparing route requests during gameplay…');
      return frame(t);
    }
    if (bench.ready) {
      if (!bench.ready(clock() - departure, rows.length, pending)) return frame(t);
    } else if (trial) {
      if (game.vehicle.drive.collision) throw new Error('Collision during the moving trial');
      trial.throttle(game.vehicle.velocity < 5 ? .55 : 0);
      if (clock() - departure < .9) return frame(t);
    }
    if (!pending) return sample(t, bench.jobs[rows.length], now);

    // The next callback closes the interval. Compare outside that interval
    // and render a normal game frame before the next sample.
    const { begin, result, ...row } = pending;
    if (row.mode !== 'control') {
      if (trial) bench.jobs[rows.length].pair[row.mode] = result;
      else check(result, bench.reference[row.i], row.mode + ' ' + row.i);
    }
    row.interval = round(now - begin);
    rows.push(row);
    pending = null;
    if (rows.length < bench.jobs.length) return frame(t);

    // Replay every moving snapshot through the unmodified game oracle
    // after the last interval. Never charge a third search to a timed frame.
    const motion = bench.verify?.();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
    const { reference, setupMs, bytes, replayCount } = bench;
    const resources = performance.getEntriesByType('resource');
    if (resources.some(r => r.responseStatus >= 400)) throw new Error('Game resource failed to load');
    parent.finish(null, {
      city: game.config.id, browser: navigator.userAgent, quality: game.quality,
      viewport: [innerWidth, innerHeight], buffer: [canvas.width, canvas.height],
      renderer: /Apple M4/i.test(gpu) ? 'Apple M4' : /SwiftShader/i.test(gpu) ? 'SwiftShader' : 'other',
      found: reference.filter(Boolean).length, walking: reference.filter(r => r?.walk !== undefined).length,
      resources: resources.length, setupMs, bytes, replayCount, landmarks: game.places.length,
      ...motion, ...summarize(rows, bench.modes), rows,
    });
  }

  return t => {
    try { tick(t); }
    catch (error) { parent.finish(String(error.stack || error)); }
  };
}
