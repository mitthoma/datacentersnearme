import { describe, expect, test } from 'vitest';
import { countyAt, toShapes } from './county.ts';

const sq = (x: number, y: number, s: number) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]];

describe('toShapes', () => {
  test('pads the code to five digits, keeps the name, and works out the bounding box over every polygon', () => {
    const [shape] = toShapes([{ id: 1001, properties: { name: 'Autauga' }, geometry: { type: 'MultiPolygon', coordinates: [[sq(0, 0, 1)], [sq(5, -3, 2)]] } }]);
    expect(shape.fips).toBe('01001');
    expect(shape.name).toBe('Autauga');
    expect(shape.box).toEqual([0, -3, 7, 1]);
    expect(shape.polygons).toHaveLength(2);
  });

  test('skips a feature with no outline, no code, or a shape that is not an area', () => {
    const shapes = toShapes([
      { id: '1', properties: { name: 'No outline' }, geometry: null },
      { properties: { name: 'No code' }, geometry: { type: 'Polygon', coordinates: [sq(0, 0, 1)] } },
      { id: '2', properties: { name: 'A point' }, geometry: { type: 'Point', coordinates: [0, 0] } },
      { id: '3', properties: { name: 'Empty' }, geometry: { type: 'MultiPolygon', coordinates: [] } },
    ]);
    expect(shapes).toEqual([]);
  });

  test('a feature with no name gets an empty one', () => {
    expect(toShapes([{ id: 47037, properties: null, geometry: { type: 'Polygon', coordinates: [sq(0, 0, 1)] } }])[0].name).toBe('');
    expect(toShapes([{ id: 47037, geometry: { type: 'Polygon', coordinates: [sq(0, 0, 1)] } }])[0].name).toBe('');
  });
});

describe('countyAt', () => {
  const shapes = toShapes([
    { id: '01001', properties: { name: 'Square' }, geometry: { type: 'Polygon', coordinates: [sq(0, 0, 10)] } },
    // A triangle whose bounding box overlaps the square's: the box alone must not decide.
    { id: '01003', properties: { name: 'Triangle' }, geometry: { type: 'Polygon', coordinates: [[[10, 0], [20, 0], [10, 10], [10, 0]]] } },
  ]);

  test('a point in the bounding box but outside the outline is not in the county', () => {
    expect(countyAt(shapes, 9, 19)).toBeNull();
    expect(countyAt(shapes, 1, 11)?.name).toBe('Triangle');
  });

  test('takes latitude first and longitude second', () => {
    const tall = toShapes([{ id: '2', properties: { name: 'Tall' }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 50], [0, 50], [0, 0]]] } }]);
    expect(countyAt(tall, 40, 0.5)?.name).toBe('Tall');
    expect(countyAt(tall, 0.5, 40)).toBeNull();
  });

  test('no shapes, no county', () => {
    expect(countyAt([], 36, -86)).toBeNull();
  });

  test('a point in one polygon of a county made of several is in that county', () => {
    const islands = toShapes([{ id: '15001', properties: { name: 'Islands' }, geometry: { type: 'MultiPolygon', coordinates: [[sq(0, 0, 1)], [sq(10, 10, 1)]] } }]);
    expect(countyAt(islands, 10.5, 10.5)?.fips).toBe('15001');
    expect(countyAt(islands, 5, 5)).toBeNull();
  });
});
