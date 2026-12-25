// Loading a world must keep the ground height the user built. Only generated
// worlds and old file formats get flat ground under objects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { extractFunction } from './helpers/extract-fn.mjs';

const source = extractFunction(path.resolve('engine/world/29-persistence-api.js'), 'applyState');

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
