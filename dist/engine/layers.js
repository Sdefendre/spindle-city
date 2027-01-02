// Texture-array layers shared by the offline baker, the world builder and the renderer.
// Facade layers hold 2x2 window bays. Mask values: 255 wall (tinted), 128 trim, 0 glass.
export const L = {
  plain: 0, brick: 1, brickWall: 2, siding: 3, shutters: 4, sidingWall: 5,
  mill: 6, millBrick: 7, granite: 8, stone: 9, stoneWall: 10,
  shop: 11, shop2: 12, roof: 13, asphalt: 14, sidewalk: 15, grass: 16,
  masonry: 17, tower: 18, civic: 19, glass: 20, leaves: 21, door: 22, noise: 23,
};
export const LAYER_COUNT = 24;
export const LAYER_SIZE = 512;

// Material kinds stored per vertex.
export const K = {
  solid: 0, facade: 1, shop: 2, ground: 3, road: 4, mark: 5, zebra: 6, dash: 7, center: 8,
  glow: 9, lamp: 10, metal: 11, leaves: 12, paint: 13, tail: 14, head: 15, glass: 16, unlit: 17, sign: 18,
};

// City chunks are squares of this many metres.
export const CHUNK = 240;
// Ground layers, bottom to top.
export const GROUND = ['area', 'walk', 'path', 'road', 'mark'];
export const PROPS = ['tree', 'lamp', 'post', 'pole', 'bench', 'bin', 'hydrant', 'stop'];
