// Loading a world must keep the ground height the user built.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { extractFunction } from './helpers/extract-fn.mjs';

const persistence = path.resolve('engine/world/29-persistence-api.js');
const source = extractFunction(persistence, 'applyState');

// Runs the real applyState on its windowed path, which writes every cell in one
// go. Engine names the test does not care about resolve to a no-op function.
function loadHeights(data, opts) {
  const heights = {};
  const known = {
    GRID: 8,
    applyGeneration: 0,
    vehicleFleet: new Map(),
    PLANET_LANDSCAPE_BIOMES: new Set(),
    TOOLS: [],
    validateWorld: () => null,
    coerceGridSize: size => size,
    normalizeAppearance: () => null,
    useWindowedHomeRendering: () => true,
    isEditableIslandCell: () => false,
    writeWorldIntentCell: (x, z, cell) => { heights[(cell.kind || cell.terrain)] = cell.terrainFloors; },
  };
  const scope = new Proxy(known, {
    has: (target, key) => key in target || !(key in globalThis),
    get: (target, key) => (key === Symbol.unscopables ? undefined : key in target ? target[key] : () => {}),
  });
  const applyState = new Function('scope', 'with (scope) { ' + source + '\nreturn applyState; }')(scope);
  assert.equal(applyState(data, opts), true);
  return heights;
}

const cells = () => [
  [0, 0, 'grass', 'sheep', 1, null, 4, null],
  [1, 0, 'grass', 'tree', 1, null, 4, null],
  { x: 2, z: 0, terrain: 'grass', kind: 'house', floors: 2, terrainFloors: 4 },
  [3, 0, 'path', null, 1, null, 4, null],
  [4, 0, 'dirt', 'corn', 1, null, 4, null],
  [5, 0, 'grass', 'rock', 1, null, 4, null],
  [6, 0, 'stone', null, 1, null, 4, null],
];
const RAISED = { sheep: 4, tree: 4, house: 4, path: 4, corn: 4, rock: 4, stone: 4 };
const FLATTENED = { sheep: 1, tree: 1, house: 1, path: 1, corn: 1, rock: 4, stone: 4 };

test('a saved world keeps raised ground under objects, paths and crops', () => {
  assert.deepEqual(loadHeights({ v: 4, gridSize: 8, cells: cells() }, { keepCamera: true }), RAISED);
});

test('a generated world still gets flat ground under objects, paths and crops', () => {
  assert.deepEqual(loadHeights({ v: 4, gridSize: 8, cells: cells() }, { flattenBuilt: true }), FLATTENED);
});

test('a file from before v4 is still flattened', () => {
  assert.deepEqual(loadHeights({ v: 3, gridSize: 8, cells: cells() }), FLATTENED);
});

test('LandscapeEngine preserves elevations even on generated and older worlds', () => {
  const world = { gridSize: 8, useLandscapeEngine: true, cells: cells() };
  assert.deepEqual(loadHeights({ ...world, v: 4 }, { flattenBuilt: true }), RAISED);
  assert.deepEqual(loadHeights({ ...world, v: 3 }), RAISED);
});

test('first boot migrates only legacy, non-landscape saves', () => {
  const current = { v: 4, cells: cells() };
  const landscape = { v: 3, useLandscapeEngine: true, cells: cells() };
  const legacy = { v: 3, cells: cells() };
  const slots = [{ state: current }, { state: landscape }, { state: legacy }];
  const storage = new Map([
    ['tinyworld:v1', JSON.stringify(current)],
    ['tinyworld:worlds.v1', JSON.stringify(slots)],
  ]);
  const migrate = extractFunction(persistence, 'migrateStiltedHouses');
  new Function('localStorage', '(' + migrate + ')()')({
    getItem: key => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  });
  assert.equal(storage.get('tinyworld:v1'), JSON.stringify(current));
  const saved = JSON.parse(storage.get('tinyworld:worlds.v1'));
  assert.deepEqual(saved[0].state, current);
  assert.deepEqual(saved[1].state, landscape);
  assert.equal(saved[2].state.cells[0][6], 1); // Sheep (tuple)
  assert.equal(saved[2].state.cells[2].terrainFloors, 1); // House (object)
  assert.equal(saved[2].state.cells[5][6], 4); // Rock
  assert.equal(storage.get('tinyworld:migration:stilts.v1'), '1');
});
