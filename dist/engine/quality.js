// Fast resolution scaling for the Auto preset. When frames are far too slow
// it reacts within a fraction of a second; the slower tier changes in
// settings-core handle gradual pressure.

export function startScale({ software, width, height, ratio }) {
  if (!software) return 1;
  // CPU rasterisers pay per pixel, so begin near 400,000 pixels.
  const pixels = width * height * ratio * ratio, floor = minScale(width, height);
  return snap(Math.min(1, Math.max(floor, Math.sqrt(400000 / pixels))), floor);
}
// Never drop below about 250,000 pixels, which keeps phone screens legible.
export const minScale = (width, height) => Math.min(1, Math.max(0.6, Math.sqrt(250000 / (width * height))));
// Resizing the canvas can stall a frame, so skip changes too small to matter.
const snap = (scale, floor) => (scale < floor * 1.1 ? floor : scale);

export function createScaler(initial = 1, { min = 0.6, target = 1000 / 30 } = {}) {
  let scale = initial, time = 0, frames = 0, calm = 0, need = 4000;
  return {
    get scale() { return scale; },
    reset(v) { scale = v; time = frames = calm = 0; },
    // Returns true when the scale changed.
    sample(ms) {
      if (!(ms > 0) || ms > 2000) return false;
      time += ms; frames++;
      if (time < 400 || frames < 3) return false;
      const mean = time / frames, span = time;
      time = frames = 0;
      if (mean > target * 1.6 && scale > min) {
        scale = snap(Math.max(min, scale * Math.max(0.7, Math.sqrt(target * 1.3 / mean))), min);
        calm = 0; need = Math.min(30000, need * 1.5);
        return true;
      }
      calm = mean < target * 0.6 ? calm + span : 0;
      if (calm > need && scale < 1) { scale = Math.min(1, scale * 1.12); calm = 0; return true; }
      return false;
    },
  };
}

// Per-tier budgets for moving things.
export const BUDGETS = {
  high: { detailed: 7, people: 160, cars: 320, screen: 150 },
  balanced: { detailed: 6, people: 120, cars: 260, screen: 220 },
  mobile: { detailed: 4, people: 90, cars: 200, screen: 320 },
};
