"use strict";

const Cesium = require("cesium");
const clone = Cesium.clone;

const loadObj = require("../../lib/loadObj");
const obj2gltf = require("../../lib/obj2gltf");
const triangulatePolygon = require("../../lib/triangulatePolygon");
const polygonTriangulationEntry = require("../../lib/polygonTriangulation");
const PolygonTriangulationEntry = require("../../lib/PolygonTriangulation");

const PolygonTriangulationError = triangulatePolygon.PolygonTriangulationError;
const concaveFloorPath = "specs/data/concave-floor/concave-floor.obj";
const collinearFloorPath = "specs/data/concave-floor/collinear-floor.obj";
const selfIntersectingFloorPath =
  "specs/data/concave-floor/self-intersecting-floor.obj";

const concaveFloor = [
  [0, 0],
  [0, 4],
  [1, 4],
  [1, 1],
  [4, 1],
  [4, 0],
];

const arrowFloor = [
  [-1.45815, 1],
  [0.54185, 1],
  [-0.33651, 0],
  [0.54185, -1],
  [-1.45815, -1],
];

const outerSquare = [
  [0, 0],
  [4, 0],
  [4, 4],
  [0, 4],
];

const squareHole = [
  [1, 1],
  [1, 3],
  [3, 3],
  [3, 1],
];

function triangleIndexSets(indices) {
  const sets = [];
  for (let i = 0; i < indices.length; i += 3) {
    sets.push(
      indices
        .slice(i, i + 3)
        .slice()
        .sort((a, b) => a - b)
        .join(","),
    );
  }
  return sets.sort();
}

function ringArea(points) {
  let area2 = 0;
  for (let i = 0; i < points.length; ++i) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    area2 += current[0] * next[1] - current[1] * next[0];
  }
  return area2 / 2;
}

function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    if (a[1] > point[1] !== b[1] > point[1]) {
      const intersectionX =
        a[0] + ((point[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
      if (intersectionX > point[0]) {
        inside = !inside;
      }
    }
  }
  return inside;
}

function pointInPolygonWithHoles(point, outer, holes) {
  return (
    pointInRing(point, outer) &&
    holes.every((hole) => !pointInRing(point, hole))
  );
}

function assertTriangulationCoversRegion(outer, holes, indices) {
  const vertices = outer.concat(...holes);
  expect(indices.length % 3).toBe(0);

  let coveredArea = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3).map((index) => vertices[index]);
    const a = triangle[0];
    const b = triangle[1];
    const c = triangle[2];
    const doubleArea =
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

    expect(Math.abs(doubleArea)).toBeGreaterThan(0);
    coveredArea += Math.abs(doubleArea) / 2;

    const centroid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
    expect(pointInPolygonWithHoles(centroid, outer, holes)).toBe(true);
  }

  const expectedArea =
    Math.abs(ringArea(outer)) -
    holes.reduce((area, hole) => area + Math.abs(ringArea(hole)), 0);
  expect(Math.abs(coveredArea - expectedArea)).toBeLessThan(1e-9);
}

function expectToThrowInvalidPolygon(callback) {
  let thrownError;
  try {
    callback();
  } catch (error) {
    thrownError = error;
  }
  expect(thrownError).toBeInstanceOf(PolygonTriangulationError);
}

describe("triangulatePolygon", () => {
  it("exposes the same implementation through the descriptive entry point", () => {
    expect(polygonTriangulationEntry).toBe(triangulatePolygon);
    expect(PolygonTriangulationEntry).toBe(triangulatePolygon);
    expect(triangulatePolygon.triangulatePolygon).toBe(triangulatePolygon);
    expect(triangulatePolygon.triangulate).toBe(triangulatePolygon);

    const { PolygonTriangulator } = triangulatePolygon;
    const triangulator = new PolygonTriangulator();
    expect(PolygonTriangulator.triangulate(concaveFloor)).toEqual(
      triangulatePolygon(concaveFloor),
    );
    expect(triangulator.triangulate(concaveFloor)).toEqual(
      triangulatePolygon(concaveFloor),
    );
  });

  it("triangulates an L-shaped concave floor along its real boundary", () => {
    const indices = triangulatePolygon(concaveFloor);

    expect(triangleIndexSets(indices)).toEqual([
      "0,1,3",
      "0,3,4",
      "0,4,5",
      "1,2,3",
    ]);
    assertTriangulationCoversRegion(concaveFloor, [], indices);
  });

  it("keeps the narrow concave boundary in the existing floor fixture", () => {
    const indices = triangulatePolygon(arrowFloor);

    expect(triangleIndexSets(indices)).toEqual(["0,1,4", "1,2,4", "2,3,4"]);
    assertTriangulationCoversRegion(arrowFloor, [], indices);
  });

  it("accepts Cartesian2, object, and flat coordinate inputs", () => {
    const cartesianPoints = concaveFloor.map(
      (point) => new Cesium.Cartesian2(point[0], point[1]),
    );
    const objectPoints = concaveFloor.map(([x, y]) => ({ x, y }));
    const flatPoints = concaveFloor.flat();
    const expectedSets = ["0,1,3", "0,3,4", "0,4,5", "1,2,3"];

    expect(triangleIndexSets(triangulatePolygon(cartesianPoints))).toEqual(
      expectedSets,
    );
    expect(triangleIndexSets(triangulatePolygon(objectPoints))).toEqual(
      expectedSets,
    );
    expect(triangleIndexSets(triangulatePolygon(flatPoints))).toEqual(
      expectedSets,
    );
  });

  it("triangulates a polygon with a disjoint hole", () => {
    const indices = triangulatePolygon(outerSquare, [squareHole]);

    expect(indices.length).toBe(24);
    expect(triangleIndexSets(indices).length).toBe(8);
    assertTriangulationCoversRegion(outerSquare, [squareHole], indices);

    expect(
      triangulatePolygon({ outer: outerSquare, holes: [squareHole] }),
    ).toEqual(indices);
    expect(triangulatePolygon(outerSquare, { holes: [squareHole] })).toEqual(
      indices,
    );
  });

  it("triangulates multiple disjoint holes", () => {
    const outer = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    const hole1 = [
      [1, 1],
      [4, 1],
      [4, 4],
      [1, 4],
    ];
    const hole2 = [
      [6, 6],
      [9, 6],
      [9, 9],
      [6, 9],
    ];

    const indices = triangulatePolygon(outer, [hole1, hole2]);
    assertTriangulationCoversRegion(outer, [hole1, hole2], indices);
  });

  it("returns a structured failure for invalid polygons", () => {
    const bowtie = [
      [0, 0],
      [3, 3],
      [0, 2],
      [2, 0],
    ];
    const result = triangulatePolygon.tryTriangulatePolygon(bowtie);

    expect(result.ok).toBe(false);
    expect(result.error).toBeInstanceOf(PolygonTriangulationError);
  });

  it("rejects too few vertices, non-finite coordinates, self-intersections, and bad holes", () => {
    expectToThrowInvalidPolygon(() =>
      triangulatePolygon([
        [0, 0],
        [1, 0],
      ]),
    );
    expectToThrowInvalidPolygon(() =>
      triangulatePolygon([
        [0, 0],
        [1, Number.NaN],
        [2, 0],
      ]),
    );
    expectToThrowInvalidPolygon(() =>
      triangulatePolygon([
        [0, 0],
        [3, 3],
        [0, 2],
        [2, 0],
      ]),
    );
    expectToThrowInvalidPolygon(() =>
      triangulatePolygon(outerSquare, [
        [
          [5, 5],
          [6, 5],
          [6, 6],
          [5, 6],
        ],
      ]),
    );
    expectToThrowInvalidPolygon(() =>
      triangulatePolygon(outerSquare, [
        [
          [1, 1],
          [5, 1],
          [5, 2],
          [1, 2],
        ],
      ]),
    );
  });
});

describe("loadObj concave floor triangulation", () => {
  let options;

  beforeEach(() => {
    options = clone(obj2gltf.defaults);
    options.overridingTextures = {};
    options.logger = () => {};
  });

  function getFirstPrimitive(data) {
    return data.nodes[0].meshes[0].primitives[0];
  }

  it("exports the L-shaped floor as triangles on the real boundary", async () => {
    const data = await loadObj(concaveFloorPath, options);
    const primitive = getFirstPrimitive(data);
    const indices = primitive.indices;

    expect(primitive.positions.length / 3).toBe(6);
    expect(indices.length).toBe(12);

    const exportedIndices = [];
    for (let i = 0; i < indices.length; ++i) {
      exportedIndices.push(indices.get(i));
    }

    expect(triangleIndexSets(exportedIndices)).toEqual([
      "0,1,3",
      "0,3,4",
      "0,4,5",
      "1,2,3",
    ]);

    let coveredArea = 0;
    for (let i = 0; i < exportedIndices.length; i += 3) {
      const triangle = exportedIndices.slice(i, i + 3).map((index) => ({
        x: primitive.positions.get(index * 3),
        y: primitive.positions.get(index * 3 + 1),
        z: primitive.positions.get(index * 3 + 2),
      }));
      const a = triangle[0];
      const b = triangle[1];
      const c = triangle[2];
      const crossY = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      expect(crossY).toBeGreaterThan(0);

      const areaXZ =
        Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
      coveredArea += areaXZ;

      const centroidX = (a.x + b.x + c.x) / 3;
      const centroidZ = (a.z + b.z + c.z) / 3;
      expect(centroidX > 1 && centroidZ > 1).toBe(false);
    }

    expect(Math.abs(coveredArea - 7)).toBeLessThan(1e-6);
  });

  it("rejects a collinear face with an explicit error", async () => {
    let thrownError;
    try {
      await loadObj(collinearFloorPath, options);
    } catch (error) {
      thrownError = error;
    }

    expect(thrownError).toBeDefined();
    expect(thrownError.message).toContain("collinear");
  });

  it("rejects a self-intersecting face with the triangulation reason", async () => {
    let thrownError;
    try {
      await loadObj(selfIntersectingFloorPath, options);
    } catch (error) {
      thrownError = error;
    }

    expect(thrownError).toBeDefined();
    expect(thrownError.message).toContain("Unable to triangulate");
    expect(thrownError.message).toContain("intersects itself");
  });
});
