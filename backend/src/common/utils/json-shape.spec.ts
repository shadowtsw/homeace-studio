import { exceededShapeOf, JSON_SHAPE_EXCEEDED, type JsonShapeLimits } from "./json-shape";

const LIMITS: JsonShapeLimits = { maxDepth: 3, maxValues: 6, maxKeysPerObject: 3 };

function shapeOf(value: unknown, limits: JsonShapeLimits = LIMITS) {
  return exceededShapeOf({ bytes: Buffer.from(JSON.stringify(value)), limits });
}

describe("exceededShapeOf", () => {
  it("lets a body within every limit pass", () => {
    expect(shapeOf({ a: 1, b: [1, 2], c: { d: "x" } })).toBeNull();
  });

  it("counts every value: members, array items and containers", () => {
    // a, b, b[0], b[1], c, d: 6
    expect(shapeOf({ a: 1, b: [1, 2], c: { d: "x" } })).toBeNull();
    expect(shapeOf({ a: 1, b: [1, 2, 3], c: { d: "x" } })).toBe(JSON_SHAPE_EXCEEDED.values);
  });

  it("counts the keys of each object on its own", () => {
    expect(shapeOf({ a: { x: 1, y: 2, z: 3 } })).toBeNull();
    expect(shapeOf({ a: 1, b: 2, c: 3, d: 4 })).toBe(JSON_SHAPE_EXCEEDED.keysPerObject);
    // Keys of a nested object do not count for the outer one
    expect(shapeOf({ a: { x: 1 }, b: { y: 1 }, c: 1 })).toBeNull();
  });

  it("counts objects and arrays inside each other", () => {
    expect(shapeOf([[{}]])).toBeNull();
    expect(shapeOf([[[[]]]])).toBe(JSON_SHAPE_EXCEEDED.depth);
  });

  it("looks past colons, commas and brackets inside texts, also after escaped quotes", () => {
    const text = 'a:b,c,{d:[e]} "quoted" \\ back';
    expect(shapeOf({ a: text, b: text })).toBeNull();
  });

  it("counts an empty array or object as no items", () => {
    expect(shapeOf({ a: [], b: {}, c: [] })).toBeNull();
  });

  it("does not mind blanks between the parts", () => {
    const text = '{ "a" : [ 1 , 2 ] ,\n\t"b" : 1 }';
    expect(exceededShapeOf({ bytes: Buffer.from(text), limits: LIMITS })).toBeNull();
  });

  it("stops at the first limit passed, without reading the rest", () => {
    const wide = `{${Array.from({ length: 10 }, (_, index) => `"k${index}":0`).join(",")}`;
    // Broken after the wide part: the count ends before it would matter
    expect(exceededShapeOf({ bytes: Buffer.from(`${wide},"x":[[[[`), limits: LIMITS })).toBe(
      JSON_SHAPE_EXCEEDED.keysPerObject,
    );
  });
});
