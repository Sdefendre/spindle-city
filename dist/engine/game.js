// The game itself: wires input, simulation, interface and rendering together.
import { createWorld } from './world.js';
import { loadAsset, releaseAsset, setBackgroundLanes } from './assets.js';
import { loadOuter } from './citymap.js';
import { findPlaces, spawnPoint, S } from './geo.js';
import { lighting, clockLabel, createClock } from './atmosphere.js';
import { createMesh } from './mesh.js';
import { expandMesh } from './modelfmt.js';
import { L, K } from './layers.js';
import { clamp, basis } from './math.js';
import { createCameraRig, bindView, SHAKE_HIT, HARD_HIT } from './camera.js';
import { createActor, createCast, PLAYER_LOOK } from './actors.js';
import { createCrowdView, createKnockdowns } from './crowd.js';
import { createFleetView, makeCivilian, makeEV, savedEV } from './fleet.js';
import { createCockpit, driverView } from './cockpit.js';
import { shopSigns, createLabels, createSignals } from './scenery.js';
import { createNavigation, createGarage, bindEVSelector, createMarkers } from './features.js';
import { createControls, focusMenu, navigateMenu, createPadStatus } from './controls.js';
import { startScale, minScale, createScaler, BUDGETS } from './quality.js';

import { encounters, walkStart } from '../encounters.js';
import { initConversation } from '../conversation.js';
import { buildConversation } from '../conversation-core.js';
import { makeBrain } from '../npc-brain.js';
import { makeVoice, openingResidents } from '../npc-voice.js';
import { discoveryKey, discoveries, discoveryNotice, renderPassport, renderDiscoveries } from '../passport.js';
import { routeCue, formatDistance, assistedMotion, bypassObstacle } from '../route-guide.js';
import { terrainSampler, updateTerrainPanel } from '../navigation-terrain.js';
import { speedLimit } from '../vehicle-core.js';
import { initSettings } from '../settings.js';
import { createPedestrians } from '../pedestrians.js';
import { planRoadRoute } from '../route-planner.js';
import { mergeAxis } from '../gamepad.js';
import { createPlayerDriving } from '../player-car.js';
import { updateTraffic } from '../traffic.js';
import { createFleet } from '../lanes.js';
import { createDrivingAudio } from '../audio.js';
import { bindCinematic, bindHelp, dockTravel, setText, stopForSafety } from '../hud.js';
import { initPhoto } from '../photo.js';
import { drawDrivingDisplay, drawNavigation } from '../driving-view.js';
import { readPreference, writePreference } from '../preferences.js';

const $ = (id) => document.getElementById(id);
const shown = (id) => !$(id).classList.contains('hidden');
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const storage = (() => { try { return window.localStorage; } catch { return null; } })();

export async function startGame({ config, geo: Geo, bytes, renderer, surfaces }) {
  const isMobile = matchMedia('(pointer:coarse)').matches;
  const canvas = $('game'), query = new URLSearchParams(location.search);
  const mini = $('mini').getContext('2d'), big = $('bigmap').getContext('2d');

  // ---------- world ----------
  const places = findPlaces(Geo, config), spawn = spawnPoint(Geo, config, places);
  const player = { ...spawn };
  const rig = createCameraRig(Geo);
  rig.yaw = spawn.heading - Math.PI;
  const labels = createLabels(renderer);
  let props = [], lamps = new Float32Array(0), driving = null, signals = null;
  const rebuildCollision = () => {
    // Signal poles are appended after the fixed props, so rebuild from fixed ones only.
    props = props.filter((p) => p.kind !== 'signal pole');
    driving = createPlayerDriving(Geo, { propColliders: props });
    signals = createSignals(renderer, Geo, props, signals);
  };
  const world = createWorld(renderer, {
    onLayout(m) {
      props = props.concat(m.colliders);
      const all = new Float32Array(lamps.length + m.lamps.length);
      all.set(lamps); all.set(m.lamps, lamps.length); lamps = all;
      renderer.setLamps(lamps, Geo.W * S, Geo.H * S);
      labels.add(m.signs);
      if (m.outer) rebuildCollision();
    },
    onLabels: (list) => labels.add(list),
  });

  // ---------- quality ----------
  let options = { tier: 'high', ratio: 1, far: 900 }, budget = BUDGETS.high, auto = true;
  const fixedScale = query.has('fixedres'), lights = query.get('lights') !== 'off';
  const scaler = createScaler(1, { min: minScale(innerWidth, innerHeight), target: renderer.software ? 60 : 1000 / 30 });
  const applyScale = () => renderer.configure({ ...options, ratio: options.ratio * (auto ? scaler.scale : 1) });
  let cam = { eye: rig.eye, target: rig.target, fov: 68 };
  const settings = initSettings({
    setQuality(o, prefs) {
      const was = auto && options.ready;
      options = { ...o, ready: true };
      budget = BUDGETS[o.tier];
      auto = prefs.quality === 'auto' && !fixedScale;
      if (auto && !was) scaler.reset(startScale({ software: renderer.software, width: innerWidth, height: innerHeight, ratio: o.ratio }));
      applyScale();
    },
    configure: rig.configure,
    right: () => basis(cam.eye, cam.target).r,
    stats: () => ` · ${renderer.stats.calls} draws · ${Math.round(renderer.stats.tris / 1000)}k tris`,
  }, isMobile);
  const keyName = settings.key;
  renderer.warm();

  const streamRadius = () => Math.min(options.far, renderer.software ? 600 : 1200);
  const built = world.start(bytes, config.id, [spawn.x, spawn.y], Math.min(streamRadius(), 420));
  built.catch(() => {});

  const ground = createMesh(4);
  ground.mat('#7d8270', L.grass, K.ground);
  ground.quad([-3000, 0, -3000], [Geo.W * S + 3000, 0, -3000], [Geo.W * S + 3000, 0, Geo.H * S + 3000], [-3000, 0, Geo.H * S + 3000]);
  renderer.setBase(ground.finish());
  renderer.setSigns(shopSigns());

  // ---------- state ----------
  let firstPerson = false, started = false, paused = false, mapOpen = false, mapStreet = false, mapPreview = null;
  let elapsed = 0, last = 0, nearest = null, vehicle = null, autoRoute = null, uiTimer = 0, mapDrawTime = 0;
  let roadType = '', rough = false, lastHardHit = -9, lookingBack = false, walking = false, running = false;
  let padLookHold = 0, padMenu = null, focused = document.hasFocus(), toastTimer;
  const KEY = discoveryKey(config.id), found = discoveries(config);

  function toast(t) {
    $('toast').textContent = t; $('toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4500);
  }

  const clock = createClock(config.id, storage, query.get('weather'));
  if (query.has('hour') && Number.isFinite(+query.get('hour'))) clock.state.hour = +query.get('hour');
  let atmo = lighting(clock.state.hour, clock.weather, options.far);

  const audio = createDrivingAudio(toast, Geo.waterAll), honk = () => audio.event('horn');
  let soundOn = readPreference('sound') === 'on';
  audio.setMuted(!soundOn);

  // ---------- population ----------
  let seed = 213;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const cars = [], fleetView = createFleetView(renderer), cockpit = createCockpit(renderer);
  const fleet = createFleet(Geo, cars, makeCivilian, rand);
  const ev = makeEV(savedEV(), curbSpot());
  cars.push(ev);
  function curbSpot() {
    const at = Geo.nearestRoad(spawn.x + 12, spawn.y + 5, true), h = Math.PI / 2 - at.angle;
    const curb = clamp((at.r?.width || 0) * S / 2 - 1.1, 0, 3.6) / S, x = at.x - Math.cos(h) * curb, y = at.y + Math.sin(h) * curb;
    return Geo.blocked(x, y) ? { x: at.x, y: at.y, heading: h } : { x, y, heading: h };
  }
  const crowd = createPedestrians(null, Geo, rand);
  crowd.update(0, 0, player);
  const cast = createCast(renderer), avatar = createActor(cast.standIn(PLAYER_LOOK));
  const crowdView = createCrowdView(renderer, cast, config.id), knockdowns = createKnockdowns(Geo, isMobile ? 3 : 6);
  const markers = createMarkers(renderer, places);

  const [tex] = await Promise.all([surfaces, built]);
  if (tex) renderer.setSurfaces({ ...tex.images, cols: tex.cols, pad: tex.pad });
  rebuildCollision();
  fleet(player, settings.tier, 0);

  // ---------- discoveries and cities ----------
  function save() { try { storage.setItem(KEY, JSON.stringify({ found: [...found] })); } catch { /* session only */ } }
  function refresh() {
    $('count').textContent = found.size + ' / ' + places.length;
    $('progressBar').style.width = found.size / Math.max(1, places.length) * 100 + '%';
    renderDiscoveries($('placeList'), config, places, found);
  }
  refresh();
  function openCities() {
    renderPassport($('cityChoices'), Object.values(window.CITY_CONFIGS), config, found, changeCity);
    input.release();
    show('cityOverlay', true);
    $('cityChoices').querySelector('button:not([aria-current="true"])')?.focus();
  }
  const closeCities = () => show('cityOverlay', false);
  function changeCity(id) {
    if (id === config.id) return closeCities();
    const url = new URL(location.href);
    try { storage.setItem(window.CITY_SELECTION_KEY, id); } catch { /* the URL carries it */ }
    url.searchParams.set('city', id);
    location.assign(url);
  }
  $('cityButton').onclick = $('startCityButton').onclick = openCities;
  $('mapCityButton').onclick = () => { mapOpen = false; show('mapOverlay', false); openCities(); };
  $('closeCities').onclick = closeCities;

  // ---------- input ----------
  const input = createControls({
    canvas, mapKey: settings.input,
    canLook: () => started && !paused && !mapOpen,
    look: (dx, dy) => rig.look(dx, dy * settings.lookY),
    zoom: (d) => { rig.distance = clamp(rig.distance + d, 2.8, 12); },
    onPedal: () => { if (activeOverlay()) return false; wakeAudio(); return true; },
  });
  const resetInput = () => input.reset();

  // ---------- movement ----------
  function isBlocked(x, y, radius = 0.35) {
    const r = radius * 1.5;
    if (Geo.blocked(x, y) || Geo.blocked(x + r, y) || Geo.blocked(x - r, y) || Geo.blocked(x, y + r) || Geo.blocked(x, y - r)) return true;
    if (driving.world.blocksWalker(x * S, y * S, radius)) return true;
    if (!vehicle) for (const p of crowd.pedestrians) {
      if ((p.c.root.visible || p.knocked) && Math.hypot((x - p.x) * S, (y - p.y) * S) < radius + (p.knocked ? 0.55 : 0.27)) return true;
    }
    const sideLimit = 0.94 + radius * 0.6, fwdLimit = 2.32 + radius * 0.6, reach = sideLimit + fwdLimit;
    for (const c of cars) {
      if (c === vehicle) continue;
      const dx = (x - c.x) * S, dz = (y - c.y) * S;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      const co = Math.cos(c.heading), si = Math.sin(c.heading);
      if (Math.abs(dx * co - dz * si) < sideLimit && Math.abs(dx * si + dz * co) < fwdLimit) return true;
    }
    return false;
  }
  function move(dx, dy, radius = 0.35) {
    const sx = player.x, sy = player.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.5));
    for (let i = 0; i < n; i++) {
      if (!isBlocked(player.x + dx / n, player.y, radius)) player.x += dx / n;
      if (!isBlocked(player.x, player.y + dy / n, radius)) player.y += dy / n;
    }
    return Math.hypot(player.x - sx, player.y - sy) > 1e-9;
  }
  function nearestCar() {
    let best = null, d = 10.5;
    for (const c of cars) { const k = dist(player, c); if (k < d) { d = k; best = c; } }
    return best;
  }
  const halt = (c) => { rig.resetCar(c); c.parked = true; c.velocity = 0; c.steer = 0; };
  const showMode = () => { $('mode').textContent = vehicle ? 'DRIVING' : firstPerson ? 'FIRST PERSON' : 'ON FOOT'; uiTimer = 1; };
  function leaveCar() { if (vehicle) { halt(vehicle); vehicle = null; } input.setReverse(false); }
  function place(x, y, heading, pitch = 0) {
    Object.assign(player, { x, y, heading });
    rig.yaw = heading - Math.PI; rig.pitch = pitch; rig.snap = true;
    showMode();
  }
  function parkNear(spot) {
    const near = Geo.nearestRoad(spot.x, spot.y, true);
    if (!near || !Number.isFinite(near.x)) return;
    const h = Math.PI / 2 - near.angle, lane = clamp((near.r?.width || 18) * S / 2 - 1.15, 1.4, 3.2) / S;
    const fx = Math.sin(h), fy = Math.cos(h), bx = near.x - fy * lane, by = near.y + fx * lane;
    let x = bx, y = by;
    for (const along of [6.5, -6.5, 11, -11, 0]) {
      const tx = bx + fx * along, ty = by + fy * along;
      if (!Geo.blocked(tx, ty) && Math.hypot(tx - spot.x, ty - spot.y) > 4.5) { x = tx; y = ty; break; }
    }
    if (Geo.blocked(x, y)) ({ x, y } = Geo.safePoint(near.x, near.y));
    halt(ev);
    Object.assign(ev, { x, y, heading: h });
  }
  function teleport(point, heading, label, pitch = 0) {
    if (!point) return;
    if (autoRoute) cancelAuto();
    mapPreview = null;
    leaveCar();
    place(point.x, point.y, heading, pitch);
    parkNear(point);
    needOuter();
    toast(label);
  }

  // ---------- residents ----------
  const locals = encounters(), voice = makeVoice(audio), brain = makeBrain();
  const talkButton = $('talkButton');
  let speaker = null, encounterTimer = 0;
  const canTalk = (p) => !!p?.active && !p.knocked;
  const audible = () => soundOn && focused && !document.hidden;
  const speak = (person, text, key) => { if (audible() && audio.mix.master > 0) voice.speak(person, text, key); };

  function greet(checkApproach) {
    if (vehicle) {
      if (locals.near) { locals.leave(); voice.stop(); talkButton.hidden = true; }
      return;
    }
    const prior = locals.near;
    const { near, greet: hello, approaching } = locals.update(crowd.pedestrians, player, elapsed, Geo.blocked, checkApproach && audible() && !voice.muted, !checkApproach);
    if (prior && prior !== near) voice.stop();
    if (approaching) voice.prepareHello(approaching.id);
    const hidden = !canTalk(near);
    if (talkButton.hidden !== hidden) talkButton.hidden = hidden;
    if (hidden) return;
    if (hello || talkButton.dataset.speaker !== String(near.id) || talkButton.dataset.key !== keyName('t')) {
      talkButton.dataset.key = keyName('t'); talkButton.dataset.speaker = String(near.id);
      const { local, story } = buildConversation({ config, places, player, ped: near });
      near.until = elapsed + 8;
      crowdView.ensure(near);
      setText(talkButton, 'Talk to ' + local.name.split(' ')[0] + (isMobile ? '' : ' · ' + keyName('t')));
      if (hello) { toast(story.hello); speak(local, story.hello, 'hello'); }
    }
  }
  const conversation = initConversation({
    config, places, player, ...brain, voice, onLine: speak,
    onOpen(ped) { resetInput(); audio.setChat(true); speaker = ped; crowdView.ensure(ped); },
    onClose() { talkButton.blur(); voice.stop(); audio.setChat(false); speaker = null; rig.snap = true; resetInput(); },
  });
  function talk() { if (!vehicle && canTalk(locals.near)) conversation.open(locals.near); }
  talkButton.onclick = talk;

  function portrait(p) {
    const angle = Math.atan2(player.x - p.x, player.y - p.y), dx = Math.sin(angle), dz = Math.cos(angle), x = p.x * S, z = p.y * S;
    const tall = renderer.aspect < 0.86, h = 1.6 * p.scale, range = tall ? 1.72 : 1.98, pan = tall ? 0 : Math.min(0.426, renderer.aspect * 0.27);
    p.c.root.rotation.y = angle;
    return { angle, cam: { eye: [x + dx * range, h + 0.1, z + dz * range], target: [x + dz * pan, h - (tall ? 0.385 : 0.19), z - dx * pan], fov: tall ? 40 : 30 } };
  }

  // ---------- getting in and out ----------
  function interact(vehicleOnly = false) {
    if (!started || paused || mapOpen) return;
    if (!vehicleOnly && !vehicle && locals.near) return talk();
    if (vehicle) {
      audio.event('open');
      if (autoRoute) cancelAuto();
      const ch = Math.cos(vehicle.heading), sh = Math.sin(vehicle.heading);
      for (const [lat, fwd] of [[1.8, 0], [-1.8, 0], [2.3, 0], [-2.3, 0], [0, -3.1], [0, 3.1]]) {
        const x = player.x + (ch * lat + sh * fwd) * 1.5, y = player.y + (-sh * lat + ch * fwd) * 1.5;
        if (isBlocked(x, y)) continue;
        leaveCar();
        Object.assign(player, { x, y });
        showMode(); rig.snap = true;
        return;
      }
      return toast('Find a clear space to step out.');
    }
    const c = nearestCar();
    if (c) {
      audio.event('close');
      if (autoRoute) cancelAuto();
      vehicle = c;
      Object.assign(c, { parked: true, velocity: 0, steer: 0, v: 0, blocker: null, braking: false });
      input.setReverse(false);
      place(c.x, c.y, c.heading, rig.pitch);
      toast((c.model || 'Car') + ' · ' + (input.pad.status === 'active' ? 'B / ○ to exit' : isMobile ? 'Tap EXIT' : keyName('e') + ' exit'));
      return;
    }
    toast(nearest ? nearest.name + ' — ' + nearest.desc : 'Follow a landmark marker or open the map to choose a destination.');
  }
  function setView() {
    firstPerson = !firstPerson;
    $('view').textContent = firstPerson ? 'Third person' : 'First person';
    showMode(); rig.snap = true;
    toast(firstPerson ? 'First-person view · drag to look around' : 'Third-person view · drag to orbit your character');
  }

  // ---------- map and auto drive ----------
  const destination = () => places[Number($('autoDestination').value)];
  const fmt = (m) => formatDistance(m, settings.prefs.units);
  function displayState() {
    return {
      units: settings.prefs.units, player, cars: cars.filter((c) => c !== vehicle), people: crowd.pedestrians.filter((p) => !p.knocked && p.c.root.visible),
      Geo, places, found, route: autoRoute || mapPreview, speed: vehicle?.velocity || 0, assist: !!autoRoute, road: $('district').textContent, police: [],
    };
  }
  function drawMap() {
    const state = displayState(), panel = $('terrainPanel');
    panel.hidden = !mapStreet || !Geo.elevation;
    if (!panel.hidden) updateTerrainPanel(panel, Geo, player, state.route, state.units);
    if (mapStreet) drawNavigation(big, 800, 650, { ...state, full: true });
    else drawDrivingDisplay(big, 800, 650, state);
  }
  function previewDrive() {
    mapPreview = vehicle ? planRoadRoute(Geo, player, destination(), { approach: true }) : null;
    const r = mapPreview;
    const text = r?.points.length === 1 ? 'Already at the road stop.' : r ? fmt(r.distance / 1.5) + ' · about ' + Math.max(1, Math.round(r.distance / 810)) + ' min'
      : vehicle ? 'No mapped route from here.' : 'Enter a vehicle to preview a route.';
    setText($('autoStatus'), text + (r?.walk ? ' · stop ' + fmt(r.walk) + ' from landmark' : ''));
  }
  function toggleMap() {
    if (!started) return;
    mapOpen = !mapOpen;
    show('mapOverlay', mapOpen);
    input.release();
    if (mapOpen) { if (vehicle) vehicle.velocity = 0; previewDrive(); drawMap(); } else mapPreview = null;
  }
  function cancelAuto(message) {
    autoRoute = null;
    $('routeCue').hidden = true; $('autoButton').textContent = 'Auto drive';
    if (message) toast(message);
  }
  const toggleAuto = () => { if (!started) return; if (autoRoute) cancelAuto('Auto drive cancelled'); else if (!mapOpen) toggleMap(); };
  places.forEach((p, i) => $('autoDestination').append(new Option(p.name, String(i))));
  $('autoButton').onclick = toggleAuto;
  $('startAuto').onclick = () => {
    const status = $('autoStatus'), p = destination();
    status.textContent = '';
    if (vehicle?.destroyed) { status.textContent = 'Repair the vehicle first.'; return; }
    if (!vehicle) { status.textContent = 'Enter a car before starting auto drive.'; return; }
    if (!p) { status.textContent = 'Choose a destination.'; return; }
    const route = planRoadRoute(Geo, { x: player.x, y: player.y }, p, { approach: true });
    if (route?.points.length === 1) { status.textContent = 'Already at the road stop.'; return; }
    if (!route) { status.textContent = 'No mapped driving route found from here.'; return; }
    mapPreview = null;
    autoRoute = { ...route, index: 0, name: p.name, blockedTime: 0 };
    vehicle.velocity = 0;
    $('autoButton').textContent = 'Cancel auto';
    mapOpen = false; show('mapOverlay', false); input.release();
    toast('Auto drive to ' + p.name + ' · steer or brake to cancel');
  };
  $('mapViewToggle').onclick = () => {
    mapStreet = !mapStreet;
    const title = mapStreet ? 'Street map' : 'Driving visualization';
    document.querySelector('.maphead h2').textContent = title;
    $('bigmap').setAttribute('aria-label', title);
    $('mapViewToggle').textContent = mapStreet ? 'Driving visualization' : 'Street map';
    drawMap();
  };
  $('autoDestination').onchange = () => { previewDrive(); drawMap(); };
  $('mapButton').onclick = $('closeMap').onclick = toggleMap;
  $('reset').onclick = () => { found.clear(); save(); refresh(); drawMap(); };

  // ---------- travel ----------
  for (const name of config.tours) {
    const src = Geo.buildings.find((b) => b.name === name);
    if (!src) continue;
    const poi = Geo.data.pois.find((p) => p.name === name && p.look);
    const [cx, cy] = poi?.look ?? [(src.box.x + src.box.r) / 2, (src.box.y + src.box.b) / 2];
    const road = Geo.nearestRoad(cx, cy, true, true);
    const base = poi?.p ?? (name === 'Fall River City Hall' ? [2070, 3970] : road && Number.isFinite(road.x) ? [road.x, road.y] : [cx, cy]);
    const spot = Geo.safePoint(base[0], base[1]), btn = document.createElement('button');
    btn.textContent = name;
    btn.onclick = () => {
      mapOpen = false; show('mapOverlay', false);
      teleport(spot, Math.atan2(cx - spot.x, cy - spot.y), name + ' · car parked nearby (' + keyName('e') + ' to drive)', -0.12);
    };
    $('architectureTour').append(btn);
  }
  const highway = Geo.roads.find((r) => r.drive && (r.id === config.highwayRoadId || config.highway?.test(r.name)));
  const ramp = highway ? Geo.routePoint(highway, Math.min(80, highway.p.length * 16)) : null;
  $('home').onclick = () => teleport(spawn, spawn.heading, 'Back downtown');
  $('highwayButton').textContent = config.highwayLabel;
  $('highwayButton').title = 'Jump to ' + config.highwayLabel;
  $('highwayButton').onclick = () => {
    if (!ramp) return toast('A mapped highway access point is not available in this extract.');
    if (autoRoute) cancelAuto();
    mapPreview = null;
    const h = Math.PI / 2 - ramp.angle, x = ramp.x - Math.cos(h) * 3.3, y = ramp.y + Math.sin(h) * 3.3;
    const at = Geo.blocked(x, y) ? Geo.safePoint(ramp.x, ramp.y) : { x, y };
    vehicle ||= ev;
    halt(vehicle); input.setReverse(false);
    Object.assign(vehicle, { x: at.x, y: at.y, heading: h });
    place(at.x, at.y, h);
    needOuter();
    toast(config.highwayLabel + ' · in your car');
  };

  // ---------- menus ----------
  function setPaused(v) { paused = v; show('pauseOverlay', v); settings.pause(v); input.release(); input.neutral(); if (v) clock.save(); }
  const pause = () => { if (started && !mapOpen) setPaused(!paused); };
  const tune = (d) => { if (vehicle) audio.tune(d); };
  $('pause').onclick = $('resume').onclick = pause;
  $('radioButton').onclick = () => tune(1);
  const toggleCinema = bindCinematic(document.body, canvas, $('cinemaButton'), pause, $('cinematicExit'), input.resetTouch);
  dockTravel(pause);
  const help = bindHelp(audio, resetInput);
  addEventListener('resize', () => { if (help.active) draw(last, 0); });

  const photoCam = { eye: [0, 0, 0], target: [0, 0, 0], fov: 68 };
  const photo = initPhoto({
    camera: photoCam, canvas, cockpit: { visible: false }, resetInput,
    getSubject: () => {
      Object.assign(photoCam, { eye: [...rig.eye], target: [...rig.target], fov: rig.fov });
      return { at: [player.x * S, 0.08, player.y * S], visible: !firstPerson };
    },
    render: (t) => draw(t * 1000, 0, photoCam),
  });
  $('photoButton').onclick = () => { if (!activeOverlay()) photo.open(); };

  function activeOverlay() {
    if (help.active) return help.dialog;
    for (const id of ['cityOverlay', 'mapOverlay', 'pauseOverlay', 'start']) if (shown(id)) return $(id);
    return null;
  }
  function haltForSafety() {
    conversation.close(); voice.stop(); audio.setActive(false);
    resetInput(); padLookHold = 0;
    stopForSafety(photo, vehicle, autoRoute ? cancelAuto : null, () => {
      if (started && !paused) { if (mapOpen) toggleMap(); setPaused(true); }
    });
  }

  const nav = createNavigation({ geo: Geo, player, places, renderer, toast, isStarted: () => started });
  const garage = createGarage({
    geo: Geo, player, toast, getVehicle: () => vehicle, setWaypoint: nav.setWaypoint,
    closeMap: () => { if (mapOpen) { document.activeElement?.blur(); toggleMap(); } },
  });
  bindEVSelector(ev, (id) => fleetView.loadEV(id), toast, (id) => cockpit.load(id));

  const shortcuts = { t: talk, e: () => interact(!!nearestCar()), v: setView, c: toggleCinema, r: () => tune(1), p: photo.open, h: help.open, f: toggleAuto };
  addEventListener('keydown', (e) => {
    if (photo.active || conversation.active || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.target instanceof Element ? e.target : null;
    if (el?.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"])')) return;
    const raw = e.key.toLowerCase();
    if (!e.repeat && started && !paused && !help.active) {
      if (raw === 'g') nav.cycle();
      if (raw === 'n') { clock.skip(); toast('Time skipped three hours'); }
    }
    if (el?.closest('button,a[href]') && e.key !== 'Escape') return;
    const menu = activeOverlay();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    const key = settings.input(e.key);
    if (key) input.keys[key] = true;
    if (e.repeat) return;
    if (!menu && Object.hasOwn(shortcuts, key)) shortcuts[key]();
    if (key === 'm' && (!menu || menu.id === 'mapOverlay')) toggleMap();
    if (e.key === 'Escape') { if (shown('cityOverlay')) closeCities(); else if (mapOpen) toggleMap(); else pause(); }
  });
  addEventListener('blur', () => { focused = false; haltForSafety(); });
  addEventListener('focus', () => { focused = true; input.neutral(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) haltForSafety(); });
  document.addEventListener('app-pausing', haltForSafety);
  addEventListener('gamepaddisconnected', (e) => {
    if (e.gamepad?.index === input.padState.index) { haltForSafety(); toast('Controller disconnected · game paused'); }
  });

  // ---------- sound ----------
  function refreshSound() {
    $('sound').textContent = !soundOn ? 'Sound off' : audio.ready ? 'Sound on' : 'Enable sound';
    $('sound').setAttribute('aria-pressed', String(soundOn && audio.ready));
  }
  const wakeAudio = () => { if (soundOn) audio.unlock().then(refreshSound); };
  $('sound').onclick = async () => {
    if (soundOn && !audio.ready) await audio.unlock(); else soundOn = !soundOn;
    audio.setMuted(!soundOn);
    if (soundOn) await audio.unlock(); else voice.stop();
    writePreference('sound', soundOn ? 'on' : 'off');
    refreshSound();
  };
  refreshSound();
  for (const ev2 of ['pointerdown', 'keydown', 'touchend']) document.addEventListener(ev2, () => { if (started && !audio.ready) wakeAudio(); }, { passive: true });

  // ---------- start ----------
  function begin(id) {
    started = focused = true;
    document.body.classList.add('playing');
    show('start', false); $(id).blur();
    rig.snap = true;
    streamLater();
  }
  $('play').onclick = () => {
    begin('play');
    player.x = ev.x; player.y = ev.y;
    interact();
    if (!firstPerson) setView();
    wakeAudio();
    toast(isMobile ? 'Drag to look · left stick steers · GO / BRAKE drive' : `${keyName('w')} / ${keyName('s')} drive · ${keyName('a')} / ${keyName('d')} steer · ${keyName('v')} view · ${keyName('m')} map`);
  };
  $('walkStart').onclick = () => {
    begin('walkStart');
    const point = walkStart(crowd.pedestrians, player, isBlocked);
    if (point) {
      place(point.x, point.y, point.heading, rig.pitch);
      point.ped.until = elapsed + 12;
      parkNear(player);
      crowdView.ensure(point.ped);
      if (soundOn) voice.prepareHello(point.ped.id);
    }
    wakeAudio();
    toast(isMobile ? 'Walk up to a local to talk. Tap DRIVE near any car.' : 'Walk up to a local to talk. Press ' + keyName('e') + ' beside a car to take it.');
  };
  const viewHeld = bindView($('view'), setView, () => !!vehicle);
  $('fullscreen').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => toast('Open the game in your browser for full screen.'));
  };
  $('gearTouch').onclick = () => {
    if (!vehicle) return;
    if (Math.abs(vehicle.velocity || 0) > 0.3) return toast('Stop before changing direction');
    input.setReverse(!input.reverse);
  };
  $('interactTouch').onclick = () => interact(true);

  // ---------- simulation ----------
  function offscreen(c) {
    const dx = c.x * S - cam.eye[0], dz = c.y * S - cam.eye[2], fx = cam.target[0] - cam.eye[0], fz = cam.target[2] - cam.eye[2];
    const along = (dx * fx + dz * fz) / (Math.hypot(fx, fz) || 1), across = Math.abs(dx * fz - dz * fx) / (Math.hypot(fx, fz) || 1);
    return along < 0 || across > along * Math.tan(cam.fov * Math.PI / 360) * renderer.aspect * 1.3;
  }

  function driveStep(v, dt, forward, side, brake, boosting) {
    const before = v.velocity || 0;
    let moving = false;
    if (autoRoute && (Math.abs(forward) > 0.05 || Math.abs(side) > 0.05 || brake > 0.02 || input.pad.driveInput)) cancelAuto('Auto drive cancelled · manual control');
    if (autoRoute) {
      const pts = autoRoute.points;
      while (autoRoute.index < pts.length && dist(pts[autoRoute.index], player) < 0.35) autoRoute.index++;
      if (autoRoute.index >= pts.length) {
        v.velocity = 0;
        cancelAuto(autoRoute.walk ? 'Road ends here · ' + fmt(autoRoute.walk) + ' to landmark' : 'Arrived near your destination');
      } else {
        const m = assistedMotion(autoRoute, player, before, dt);
        v.heading = m.heading; v.steer = 0;
        moving = move(m.x, m.y, 0.85);
        v.velocity = moving ? m.velocity : 0;
        if (!moving && dt > 0) {
          autoRoute.blockedTime += dt;
          if (autoRoute.blockedTime > 0.75 && !autoRoute.tried) { autoRoute.tried = true; bypassObstacle(autoRoute, player, isBlocked, Geo.nearestRoad); }
          if (autoRoute.blockedTime > 3) cancelAuto('Auto drive stopped · road is blocked');
        } else if (moving) { autoRoute.blockedTime = 0; autoRoute.tried = false; }
      }
      v.drive = { speed: v.velocity || 0, acceleration: dt ? ((v.velocity || 0) - before) / dt : 0, lateral: 0, impact: 0, collision: null, braking: v.velocity < before - 1e-3, reversing: false, auto: true };
    } else {
      const fast = roadType === 'motorway' || roadType === 'motorway_link' || roadType === 'trunk';
      const b = brake > 0.02 ? brake : 0, throttle = b ? 0 : forward;
      const r = driving.step(v, { throttle, steer: side, brake: b, maxSpeed: speedLimit(v, fast ? 27 : 18, boosting, dt), boost: boosting, wet: clock.weather.wet }, dt, cars);
      player.x = v.x; player.y = v.y;
      moving = r.travel > 1e-4;
      v.drive = { speed: v.velocity, acceleration: r.acceleration, lateral: r.lateral, impact: r.impact, impactDirection: r.impactDirection, collision: r.collision,
        braking: b > 0 || (throttle < 0 && v.velocity > 0.05) || (throttle > 0 && v.velocity < -0.05), reversing: v.velocity < -0.05, auto: false };
      if (r.impact > SHAKE_HIT) { rig.impact(r.impact); audio.event('impact', r.impact); }
      if (r.impact >= HARD_HIT && elapsed - lastHardHit > 1.5) {
        lastHardHit = elapsed;
        toast('Hard hit · ' + (r.collision === 'boundary' ? 'blocked' : r.collision || 'obstacle') + ' · ' + settings.speed(r.impact));
      }
    }
    v.x = player.x; v.y = player.y; player.heading = v.heading;
    rig.updateCar(v, dt);
    if (!input.drag && padLookHold <= 0) rig.follow(v.heading, dt, firstPerson);
    setText($('speed'), settings.speed(v.velocity));
    return moving;
  }

  function update(dt) {
    elapsed += dt;
    const k = input.keys, pf = input.pad, v = vehicle;
    let forward = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0) - input.joy.y, side = input.axis('d', 'a') + input.joy.x;
    if (v) forward = mergeAxis(forward, input.throttle * (input.reverse ? -1 : 1));
    padLookHold = Math.max(0, padLookHold - dt);
    if (pf.driveInput) { side = mergeAxis(side, pf.move.x); forward = mergeAxis(forward, v ? pf.throttle - pf.reverse : -pf.move.y); }
    const brake = v ? Math.max(pf.brake, input.brake, k[' '] ? 1 : 0) : 0;
    let boosting = false;
    if (v) {
      const want = !v.destroyed && (pf.move.y < -0.78 || k.shift || input.boost > 0) && brake < 0.05 && forward >= 0 && (v.velocity || 0) > -0.1;
      v.boostCharge ??= 1;
      if (!want) v.boostLock = false;
      if (want && !v.boostLock && v.boostCharge > 0) {
        boosting = true; forward = 1;
        v.boostCharge = Math.max(0, v.boostCharge - dt / 2.8);
        if (!v.boostCharge) v.boostLock = true;
      } else v.boostCharge = Math.min(1, v.boostCharge + dt / 9);
    }
    rig.yaw += input.axis('arrowleft', 'arrowright') * dt * 1.6;
    let moving = false;
    running = !!k.shift || input.run || pf.sprint;
    if (v) moving = driveStep(v, dt, forward, side, brake, boosting);
    else {
      const len = Math.max(1, Math.hypot(forward, side)), s = Math.sin(rig.yaw), c = Math.cos(rig.yaw);
      const dx = (-s * forward + c * side) / len, dz = (-c * forward - s * side) / len;
      if (Math.hypot(dx, dz) > 0.1) {
        const step = (running ? 5.8 : 2) * dt * 1.5;
        moving = move(dx * step, dz * step);
        player.heading = Math.atan2(dx, dz);
      }
      setText($('speed'), running && moving ? 'RUNNING' : moving ? 'WALKING' : 'EXPLORING');
    }
    walking = moving;
    garage.update();
    const tier = settings.tier;
    fleet(player, tier, dt, vehicle, offscreen);
    updateTraffic(Geo, cars, player, vehicle, dt, crowd.pedestrians, elapsed, honk);
    crowd.update(elapsed, dt, player, cars, vehicle, 0, tier);
    const bump = knockdowns.update(dt, vehicle, crowd.pedestrians, player);
    if (bump) { rig.impact(bump * 0.4); audio.event('impact', bump * 0.5); }

    let near2 = 1e4;
    for (const c of cars) if (c !== vehicle && !c.parked) near2 = Math.min(near2, ((c.x - player.x) ** 2 + (c.y - player.y) ** 2) * S * S);
    audio.update({
      speed: vehicle?.velocity || 0, throttle: forward, brake: brake > 0.02 ? brake : 0, acceleration: vehicle?.drive?.acceleration || 0, lateral: vehicle?.drive?.lateral || 0,
      driving: !!vehicle, walking: !vehicle && moving, running, x: player.x, y: player.y, nearTraffic: Math.max(0, 1 - Math.sqrt(near2) / 35),
      inside: firstPerson && !!vehicle, quality: tier, hour: clock.state.hour, roadType, rough, electric: !!vehicle?.evId, dt,
    });

    nearest = null;
    for (const p of places) if (dist(player, p) < 28) {
      nearest = p;
      if (!found.has(p.name)) { found.add(p.name); save(); refresh(); toast(discoveryNotice(config, found, p.name)); }
    }
    clock.tick(dt);
    nav.update(dt);

    uiTimer += dt; encounterTimer += dt;
    const refreshHUD = uiTimer > 0.18;
    if (refreshHUD || (!vehicle && encounterTimer >= 0.05)) { encounterTimer = 0; greet(refreshHUD); }
    if (refreshHUD) { uiTimer = 0; updateHUD(boosting); }
  }

  function updateHUD(boosting) {
    settings.captions(cars, vehicle, player, S);
    document.body.classList.toggle('driving', !!vehicle);
    document.body.classList.toggle('first-person', !!vehicle && firstPerson);
    setText($('boostStatus'), boosting ? 'BOOST ACTIVE' : (vehicle?.boostCharge ?? 1) > 0.95 ? 'BOOST READY' : 'BOOST RECHARGING');
    $('boostCharge').value = vehicle?.boostCharge ?? 1;
    setText($('interactTouch'), vehicle ? 'EXIT' : 'DRIVE');
    const road = Geo.nearestRoad(player.x, player.y, true), named = Geo.nearestRoad(player.x, player.y, true, true);
    roadType = road.r?.type || '';
    rough = road.distance > (road.r?.width || 0) / 2;
    setText($('district'), named.r?.name || config.name.toUpperCase());
    if (autoRoute) { setText($('routeCue'), routeCue(autoRoute, player, settings.prefs.units)); $('routeCue').hidden = false; }
    const c = nearestCar();
    $('prompt').style.display = vehicle || c || nearest ? 'block' : 'none';
    setText($('prompt'), keyName('e') + ' · ' + (vehicle ? 'Step out' : c ? 'Take ' + (c.model || 'car') : nearest?.name || ''));
    if (!(vehicle && firstPerson) && !document.body.classList.contains('cinematic')) drawNavigation(mini, 176, 148, displayState());
  }

  // ---------- gamepad ----------
  const padStatus = createPadStatus(toast);
  function closeMenu(menu, p) {
    if (menu === help.dialog && (p.back || p.pause)) { help.close(); return true; }
    const id = menu.id;
    if (p.back) { ({ cityOverlay: closeCities, mapOverlay: toggleMap, pauseOverlay: pause })[id]?.(); return true; }
    if (p.map && id === 'mapOverlay') { toggleMap(); return true; }
    if (p.pause && id === 'pauseOverlay') { pause(); return true; }
    return false;
  }
  function pollPad(dt) {
    const menu = activeOverlay();
    if (menu !== padMenu) { padMenu = menu; input.neutral(); }
    const f = input.poll(vehicle?.velocity || 0);
    if (f.disconnected) { haltForSafety(); toast('Controller disconnected · game paused'); }
    else if (f.connected) toast('Controller connected · Menu / Options pauses · A / ✕ interacts');
    padStatus(f);
    if (document.hidden || !focused || f.status !== 'active') return;
    const p = f.pressed;
    if (conversation.active) return conversation.pad(f);
    if (photo.active) return photo.pad(f, dt);
    if (menu) { navigateMenu(menu, p, closeMenu); input.mute(); return; }
    if (p.photo) return photo.open();
    if (p.up) return help.open();
    if (p.down) toggleCinema();
    if (p.pause) return pause();
    if (p.map) return toggleMap();
    if (p.view) setView();
    if (p.back) interact(true); else if (p.confirm) interact();
    if (p.left || p.right) tune(p.right ? 1 : -1);
    if (f.look.x || f.look.y) { rig.look(f.look.x * 2.6 * dt, f.look.y * 1.5 * dt * settings.lookY); padLookHold = 1.5; }
  }

  // ---------- drawing ----------
  const people = [];
  let clockAt = -1e9;
  function draw(now, dt, override) {
    const t = now / 1000, px = player.x * S, pz = player.y * S;
    atmo = lighting(clock.state.hour, clock.weather, options.far);
    if (now - clockAt > 250 || now < clockAt) {
      clockAt = now;
      const c = clockLabel(clock.state.hour, config.name, atmo, clock.weather.name);
      setText($('time'), c.time); setText($('clockCity'), c.label);
    }
    renderer.fx.count = renderer.glow.count = 0;
    people.length = 0;
    let cabin = null, inside = false;

    if (speaker) {
      const shot = portrait(speaker);
      cam = shot.cam;
      people.push(crowdView.speaker(speaker, shot.angle, dt, voice.speaking, voice.mouth, 0.12 + 0.5 * atmo.night));
    } else if (override) cam = override;
    else {
      const rear = !!(vehicle && !mapOpen && (input.keys.q || input.pad.lookBack || viewHeld()));
      if (rear !== lookingBack) { rig.snap = true; lookingBack = rear; }
      const seat = firstPerson && vehicle && !rear ? driverView(vehicle, renderer.aspect) : null;
      inside = firstPerson;
      rig.update(dt, { player, vehicle, firstPerson, rear, seat, aspect: renderer.aspect });
      cam = rig;
      if (seat) cabin = cockpit.frame(seat, {
        display: displayState, dt, heading: vehicle.heading, steer: vehicle.steer || 0,
        reverse: vehicle.velocity < -0.05 || input.reverse, night: atmo.night > 0.5, time: $('time').textContent,
      }, now, budget.screen);
    }
    if (!cabin) cockpit.hide();

    world.update(cam.eye[0], cam.eye[2], streamRadius());
    if (!vehicle && !inside && !speaker) {
      avatar.x = px; avatar.y = 0.05; avatar.z = pz; avatar.yaw = player.heading;
      people.push(avatar.pose(dt, walking && started, running));
      renderer.fx.push(px, 0.06, pz, 0, 0.5, 0.5, 0, 0.45, 0.02, 0.03, 0.05, 0);
    }
    const light = 0.35 + 0.65 * atmo.day;
    crowdView.draw(people, crowd.pedestrians, cam.eye, dt, { limit: budget.detailed, range: budget.people, rain: atmo.rain, skip: speaker });
    markers.draw(cam.eye, elapsed, options.far);
    labels.draw(cam.eye, light);
    garage.draw(renderer, elapsed, settings.tier, light);
    nav.draw(t);
    if (atmo.night > 0.2) lampGlow(cam.eye);

    const batches = [...fleetView.draw(cars, cam.eye, dt, budget.cars, inside ? vehicle : null, atmo), ...signals.update(player, elapsed, settings.tier), markers.gems, crowdView.umbrellas];
    const beam = vehicle && !vehicle.destroyed && atmo.beam > 0.01 ? { x: px, z: pz, fx: Math.sin(vehicle.heading), fz: Math.cos(vehicle.heading), strength: atmo.beam } : null;
    renderer.render({ cam, atmo, time: t, people, batches, lights, focus: override ? cam.eye : [px, 0, pz], beam, cabin });
  }
  function lampGlow(eye) {
    let n = 0;
    for (let i = 0; i < lamps.length && n < 60; i += 3) {
      const dx = lamps[i] - eye[0], dz = lamps[i + 2] - eye[2];
      if (dx * dx + dz * dz > 180 * 180) continue;
      n++;
      renderer.glow.push(lamps[i], lamps[i + 1], lamps[i + 2], 1, 2.2, 2.2, 0, 0.9 * atmo.night, 1, 0.72, 0.4, 1);
    }
  }

  // ---------- background loading ----------
  let outer = null, later = false, opening = openingResidents[config.id] ?? 0;
  function needOuter(tries = 3) {
    outer ||= loadOuter(config, Geo).then((b) => { if (b) world.addOuter(b, config.id); })
      .catch((e) => { outer = null; console.warn('Outer map unavailable:', e.message); if (tries > 1) setTimeout(() => needOuter(tries - 1), 4000); });
    return outer;
  }
  function streamEarly() {
    if (renderer.software) setBackgroundLanes(1);
    renderer.warmLater();
    cast.load('player', true).then((m) => { if (m) { avatar.setModel(m); releaseAsset('char-player'); } });
    cockpit.load(ev.evId, true);
    opening = walkStart(crowd.pedestrians, player, isBlocked)?.ped.id ?? openingResidents[config.id] ?? 0;
    if (soundOn) voice.warm(config.id, opening);
    needOuter();
    fleetView.loadEV(ev.evId, false).catch(() => {});
    crowdView.warm(1, opening);
    setTimeout(streamLater, 2500);
  }
  function streamLater() {
    if (later) return;
    later = true;
    fleetView.loadTraffic();
    if (config.id === 'fall-river') loadAsset('landmarks').then((p) => p.meshes.forEach((m, i) => renderer.addStatic(expandMesh(p.views, 'm' + i, m)))).catch(() => {});
    crowdView.warm(isMobile || renderer.software ? 4 : 7);
    if (tex && settings.tier !== 'mobile' && !renderer.software) loadAsset('surfaces-hd').then((p) => renderer.setSurfaces({ color: p.image, cols: tex.cols, pad: tex.pad })).catch(() => {});
    if (Geo.data.elevation) Geo.elevation = terrainSampler(Geo.data.elevation, Geo.W, Geo.H);
    else fetch('assets/navigation-elevation.json').then((r) => (r.ok ? r.json() : null)).then((g) => { Geo.elevation = terrainSampler(g?.[config.id], Geo.W, Geo.H); }).catch(() => { Geo.elevation = null; });
  }

  // ---------- main loop ----------
  function frame(t) {
    requestAnimationFrame(frame);
    const live = started && !document.hidden && focused && !photo.active && !conversation.active && !help.active && !shown('cityOverlay');
    const playing = live && !paused && !mapOpen;
    settings.frame(t - last, playing, live && !playing);
    if (auto && playing && scaler.sample(t - last)) applyScale();
    const dt = clamp((t - last) / 1000, 0, 0.05);
    last = t;
    pollPad(dt);
    if (conversation.active) { audio.setActive(focused && !document.hidden); draw(t, dt); return; }
    if (photo.active || help.active) { audio.setActive(false); if (photo.active) photo.frame(dt); return; }
    audio.setActive(playing);
    if (mapOpen && t - mapDrawTime > 150) { mapDrawTime = t; drawMap(); }
    if (started && !paused && !mapOpen && !shown('cityOverlay')) update(dt);
    if (!paused && !renderer.lost()) draw(t, dt);
  }

  // entry3d.js reloads the page once a lost GPU context returns.
  canvas.addEventListener('webglcontextlost', () => { clock.save(); haltForSafety(); });

  // Read-only hook for diagnostics.
  window.spindle = { get state() { return { player: { ...player }, driving: !!vehicle, speed: vehicle?.velocity || 0, hour: clock.state.hour, weather: clock.weather.name, stats: { ...renderer.stats }, scale: scaler.scale, settled: world.settled, buildings: Geo.buildings.length, cars: cars.length }; } };

  await new Promise((resolve, reject) => {
    const first = (t) => {
      if (renderer.lost()) return reject(Error('WebGL context lost'));
      try { last = t; pollPad(0.016); draw(t, 0.016); } catch (e) { return reject(e); }
      if (renderer.lost()) return reject(Error('WebGL context lost'));
      $('walkStart').disabled = $('play').disabled = false;
      $('play').innerHTML = 'Start driving <span>↗</span>';
      settings.intro();
      if (activeOverlay() === $('start') && document.body.classList.contains('pad-nav')) focusMenu($('play'));
      canvas.dataset.ready = 'true';
      requestAnimationFrame(frame);
      setTimeout(streamEarly, 0);
      resolve();
    };
    requestAnimationFrame(first);
  });
}
