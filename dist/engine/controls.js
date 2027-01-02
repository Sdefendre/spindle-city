// Keyboard, touch, mouse-look and gamepad menu input.
import { createPadState, readPad, getPads, requireNeutral } from '../gamepad.js';

const $ = (id) => document.getElementById(id);
const idle = () => readPad(createPadState(), []);

export function createControls({ canvas, mapKey, canLook, look, zoom, onPedal }) {
  const c = { keys: {}, joy: { x: 0, y: 0 }, run: false, throttle: 0, brake: 0, boost: 0, reverse: false, drag: null, pad: idle(), padState: createPadState() };
  const stick = $('joystick');
  let stickId = null;

  const centre = () => { stickId = null; c.joy = { x: 0, y: 0 }; stick.firstChild.style.transform = ''; };
  c.resetTouch = () => { centre(); c.run = false; c.throttle = c.brake = c.boost = 0; };
  c.release = () => { c.keys = {}; c.joy = { x: 0, y: 0 }; };
  c.neutral = () => requireNeutral(c.padState);
  c.reset = () => { c.keys = {}; c.resetTouch(); c.drag = null; c.neutral(); c.pad = idle(); };
  c.mute = () => { c.pad = idle(); };
  c.poll = (speed) => (c.pad = readPad(c.padState, getPads(), { speed }));
  c.axis = (plus, minus) => (c.keys[plus] ? 1 : 0) - (c.keys[minus] ? 1 : 0);
  c.setReverse = (on) => { c.reverse = on; $('gearTouch').textContent = on ? 'R' : 'D'; };

  addEventListener('keyup', (e) => { c.keys[mapKey(e.key)] = false; });
  addEventListener('pointerdown', () => document.body.classList.remove('pad-nav'));
  document.addEventListener('click', (e) => {
    const b = e.target instanceof Element && e.target.closest('button');
    if (b && e.detail > 0 && !b.closest('.overlay,dialog')) b.blur();
  });

  // Drag to look, wheel to zoom.
  canvas.addEventListener('pointerdown', (e) => {
    if (!canLook()) return;
    c.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!c.drag || e.pointerId !== c.drag.id) return;
    look((e.clientX - c.drag.x) * 0.006, (e.clientY - c.drag.y) * 0.004);
    c.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', () => { c.drag = null; });
  canvas.addEventListener('pointercancel', () => { c.drag = null; });
  canvas.addEventListener('wheel', (e) => zoom(e.deltaY * 0.008), { passive: true });

  // Touch pedals.
  const hold = (id, set, gate) => {
    const el = $(id);
    el.onpointerdown = (e) => {
      if (gate && !onPedal()) return;
      el.setPointerCapture(e.pointerId); set(1);
    };
    el.onpointerup = el.onpointercancel = el.onlostpointercapture = () => set(0);
  };
  hold('boostTouch', (v) => { c.boost = v; }, true);
  hold('accelerateTouch', (v) => { c.throttle = v; }, true);
  hold('brakeTouch', (v) => { c.brake = v; }, true);
  hold('runTouch', (v) => { c.run = !!v; }, false);

  // Touch stick.
  const move = (e) => {
    if (stickId !== e.pointerId) return;
    const r = stick.getBoundingClientRect();
    let x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    const d = Math.hypot(x, y);
    if (d > 36) { x *= 36 / d; y *= 36 / d; }
    c.joy = { x: x / 36, y: y / 36 };
    stick.firstChild.style.transform = `translate(${x}px,${y}px)`;
  };
  stick.onpointerdown = (e) => { stickId = e.pointerId; stick.setPointerCapture(stickId); move(e); };
  stick.onpointermove = move;
  stick.onpointerup = stick.onpointercancel = stick.onlostpointercapture = centre;
  return c;
}

export function focusMenu(el) {
  if (!el) return;
  document.body.classList.add('pad-nav');
  el.focus({ preventScroll: false, focusVisible: true });
  el.scrollIntoView?.({ block: 'nearest' });
}

// D-pad navigation inside an open menu. `close(menu, pressed)` returns true when handled.
export function navigateMenu(menu, p, close) {
  const items = [...menu.querySelectorAll('button,select,input,summary,a[href]')].filter((el) => !el.disabled && el.getClientRects().length);
  const cur = items.indexOf(document.activeElement);
  if (close(menu, p)) return;
  const el = items[cur];
  if (el?.type === 'range' && (p.left || p.right)) {
    el.value = Number(el.value) + (p.right ? 5 : -5);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  if (el?.tagName === 'SELECT' && (p.left || p.right)) {
    const n = el.options.length;
    if (n) { el.selectedIndex = (el.selectedIndex + (p.right ? 1 : n - 1)) % n; el.dispatchEvent(new Event('change', { bubbles: true })); }
    return;
  }
  if (p.up || p.down || p.left || p.right) {
    focusMenu(cur < 0 ? items[0] : items[(cur + (p.down || p.right ? 1 : items.length - 1)) % items.length]);
    return;
  }
  if (!p.confirm) return;
  if (cur < 0) { if (menu.id === 'start' && !$('play').disabled) $('play').click(); else focusMenu(items[0]); }
  else if (el.tagName === 'SELECT') focusMenu(items[(cur + 1) % items.length]);
  else el.click();
}

export function createPadStatus(toast) {
  let key = '', warned = '';
  return (pad) => {
    const k = pad.status + '|' + pad.id;
    if (k === key) return;
    key = k;
    const name = pad.id.split('(')[0].trim().slice(0, 40) || 'Controller', bad = pad.status === 'unsupported';
    const text = pad.status === 'active' ? name + ' connected · standard mapping'
      : bad ? name + ' uses a non-standard mapping and is not supported. Try another browser or controller mode.'
        : 'No controller detected · connect one and press a button';
    $('padStatus').textContent = text;
    $('padHint').textContent = pad.status === 'none' ? 'Controller: connect and press a button · A / ✕ start · D-pad menus' : text;
    $('padHint').classList.toggle('pad-warn', bad); $('padStatus').classList.toggle('pad-warn', bad);
    if (bad && warned !== pad.id) { warned = pad.id; toast('Controller not supported: non-standard mapping'); }
  };
}
