"use strict";

const Cesium = require("cesium");

/**
 * Error thrown when a polygon or one of its holes cannot be triangulated as a
 * valid planar boundary.
 */
class PolygonTriangulationError extends Error {
  constructor(message, code = "INVALID_POLYGON") {
    super(message);
    this.name = "PolygonTriangulationError";
    this.code = code;
  }
}

const COORDINATE_EPSILON = 1e-12;
const ORIENTATION_EPSILON = 1e-10;

function createError(message, code) {
  return new PolygonTriangulationError(message, code);
}

function isFlatCoordinateArray(value) {
  return (
    Array.isArray(value) && value.length > 0 && typeof value[0] === "number"
  );
}

function readPoint(value, label) {
  if (Array.isArray(value)) {
    if (value.length < 2) {
      throw createError(`${label} must contain x and y coordinates`);
    }
    return createPoint(value[0], value[1], label);
  }

  if (
    value !== null &&
    typeof value === "object" &&
    "x" in value &&
    "y" in value
  ) {
    return createPoint(value.x, value.y, label);
  }

  throw createError(
    `${label} must be an [x, y] pair or an object with x and y`,
  );
}

function createPoint(x, y, label) {
  const pointX = Number(x);
  const pointY = Number(y);
  if (!Number.isFinite(pointX) || !Number.isFinite(pointY)) {
    throw createError(`${label} coordinates must be finite numbers`);
  }
  return { x: pointX, y: pointY };
}

/**
 * Normalize one boundary ring. Repeated consecutive vertices and a repeated
 * closing vertex are removed because they do not define an additional corner.
 *
 * @param {Array<Array<Number>|{x:Number,y:Number}|Cesium.Cartesian2>} ring
 * @param {String} label
 * @returns {Array<{x:Number,y:Number}>}
 */
function normalizeRing(ring, label) {
  let ringPoints = ring;

  if (isFlatCoordinateArray(ring)) {
    if (ring.length % 2 !== 0) {
      throw createError(`${label} flat coordinate array must contain pairs`);
    }
    ringPoints = [];
    for (let i = 0; i < ring.length; i += 2) {
      ringPoints.push([ring[i], ring[i + 1]]);
    }
  }

  if (!Array.isArray(ringPoints)) {
    throw createError(`${label} must be an array of vertices`);
  }

  const points = ringPoints.map((point, index) =>
    readPoint(point, `${label}[${index}]`),
  );
  const uniquePoints = [];

  for (const point of points) {
    const last = uniquePoints[uniquePoints.length - 1];
    if (!definedPoint(last) || !samePoint(last, point)) {
      uniquePoints.push(point);
    }
  }

  const first = uniquePoints[0];
  const last = uniquePoints[uniquePoints.length - 1];
  if (definedPoint(first) && definedPoint(last) && samePoint(first, last)) {
    uniquePoints.pop();
  }

  if (uniquePoints.length < 3) {
    throw createError(`${label} must contain at least three distinct vertices`);
  }

  return uniquePoints;
}

function definedPoint(point) {
  return point !== undefined && point !== null;
}

function samePoint(a, b) {
  return a.x === b.x && a.y === b.y;
}

function cross2(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function ringArea2(ring) {
  let area2 = 0;
  for (let i = 0; i < ring.length; ++i) {
    const current = ring[i];
    const next = ring[(i + 1) % ring.length];
    area2 += current.x * next.y - current.y * next.x;
  }
  return area2;
}

function coordinateMagnitude(ring) {
  let magnitude = 0;
  for (const point of ring) {
    magnitude = Math.max(magnitude, Math.abs(point.x), Math.abs(point.y));
  }
  return magnitude;
}

function assertNonDegenerateRing(ring, label) {
  const area2 = Math.abs(ringArea2(ring));
  const magnitude = coordinateMagnitude(ring);
  const tolerance = Number.EPSILON * magnitude * magnitude * 16;
  if (area2 <= tolerance) {
    throw createError(`${label} is degenerate and does not enclose an area`);
  }
}

function segmentCoordinateScale(a, b, c, d) {
  return Math.max(
    Math.abs(a.x),
    Math.abs(a.y),
    Math.abs(b.x),
    Math.abs(b.y),
    Math.abs(c.x),
    Math.abs(c.y),
    Math.abs(d.x),
    Math.abs(d.y),
  );
}

function signWithEpsilon(value, epsilon) {
  if (value > epsilon) {
    return 1;
  }
  if (value < -epsilon) {
    return -1;
  }
  return 0;
}

function pointOnSegment(a, b, point, orientationEpsilon, coordinateEpsilon) {
  if (Math.abs(cross2(a, b, point)) > orientationEpsilon) {
    return false;
  }
  return (
    point.x >= Math.min(a.x, b.x) - coordinateEpsilon &&
    point.x <= Math.max(a.x, b.x) + coordinateEpsilon &&
    point.y >= Math.min(a.y, b.y) - coordinateEpsilon &&
    point.y <= Math.max(a.y, b.y) + coordinateEpsilon
  );
}

function segmentsIntersect(a, b, c, d) {
  const scale = segmentCoordinateScale(a, b, c, d);
  const orientationEpsilon = ORIENTATION_EPSILON * scale * scale;
  const coordinateEpsilon = COORDINATE_EPSILON * Math.max(scale, 1);
  const orientation1 = cross2(a, b, c);
  const orientation2 = cross2(a, b, d);
  const orientation3 = cross2(c, d, a);
  const orientation4 = cross2(c, d, b);

  const sign1 = signWithEpsilon(orientation1, orientationEpsilon);
  const sign2 = signWithEpsilon(orientation2, orientationEpsilon);
  const sign3 = signWithEpsilon(orientation3, orientationEpsilon);
  const sign4 = signWithEpsilon(orientation4, orientationEpsilon);

  if (
    sign1 !== 0 &&
    sign2 !== 0 &&
    sign1 !== sign2 &&
    sign3 !== 0 &&
    sign4 !== 0 &&
    sign3 !== sign4
  ) {
    return true;
  }

  return (
    (sign1 === 0 &&
      pointOnSegment(a, b, c, orientationEpsilon, coordinateEpsilon)) ||
    (sign2 === 0 &&
      pointOnSegment(a, b, d, orientationEpsilon, coordinateEpsilon)) ||
    (sign3 === 0 &&
      pointOnSegment(c, d, a, orientationEpsilon, coordinateEpsilon)) ||
    (sign4 === 0 &&
      pointOnSegment(c, d, b, orientationEpsilon, coordinateEpsilon))
  );
}

function ringsIntersect(ringA, ringB) {
  for (let i = 0; i < ringA.length; ++i) {
    const a = ringA[i];
    const b = ringA[(i + 1) % ringA.length];
    for (let j = 0; j < ringB.length; ++j) {
      const c = ringB[j];
      const d = ringB[(j + 1) % ringB.length];
      if (segmentsIntersect(a, b, c, d)) {
        return true;
      }
    }
  }
  return false;
}

function ringHasSelfIntersection(ring) {
  for (let i = 0; i < ring.length; ++i) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];

    for (let j = i + 1; j < ring.length; ++j) {
      const c = ring[j];
      const d = ring[(j + 1) % ring.length];
      const adjacent = j === i + 1 || (i === 0 && j === ring.length - 1);

      if (!adjacent) {
        if (segmentsIntersect(a, b, c, d)) {
          return true;
        }
        continue;
      }

      // Adjacent edges share their boundary vertex. Reject a folded edge only
      // when another endpoint lies in the interior of the neighboring edge.
      const scale = segmentCoordinateScale(a, b, c, d);
      const orientationEpsilon = ORIENTATION_EPSILON * scale * scale;
      const coordinateEpsilon = COORDINATE_EPSILON * Math.max(scale, 1);
      if (
        pointOnSegment(b, d, a, orientationEpsilon, coordinateEpsilon) &&
        !samePoint(a, d)
      ) {
        return true;
      }
      if (
        pointOnSegment(a, b, d, orientationEpsilon, coordinateEpsilon) &&
        !samePoint(d, a)
      ) {
        return true;
      }
    }
  }
  return false;
}

function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    if (a.y > point.y !== b.y > point.y) {
      const intersectionX = a.x + ((point.y - a.y) * (b.x - a.x)) / (b.y - a.y);
      if (intersectionX > point.x) {
        inside = !inside;
      }
    }
  }
  return inside;
}

function validateRings(outerRing, holeRings) {
  assertNonDegenerateRing(outerRing, "Outer polygon");
  if (ringHasSelfIntersection(outerRing)) {
    throw createError("Outer polygon boundary intersects itself");
  }

  for (let holeIndex = 0; holeIndex < holeRings.length; ++holeIndex) {
    const hole = holeRings[holeIndex];
    const label = `Hole ${holeIndex + 1}`;

    assertNonDegenerateRing(hole, label);
    if (ringHasSelfIntersection(hole)) {
      throw createError(`${label} boundary intersects itself`);
    }
    if (ringsIntersect(outerRing, hole)) {
      throw createError(`${label} intersects the outer polygon boundary`);
    }
    if (!pointInRing(hole[0], outerRing)) {
      throw createError(`${label} is outside the outer polygon`);
    }

    for (let otherIndex = 0; otherIndex < holeIndex; ++otherIndex) {
      const otherHole = holeRings[otherIndex];
      if (ringsIntersect(hole, otherHole)) {
        throw createError(`${label} intersects hole ${otherIndex + 1}`);
      }
      if (pointInRing(hole[0], otherHole) || pointInRing(otherHole[0], hole)) {
        throw createError("Polygon holes must be disjoint");
      }
    }
  }
}

function triangulateRings(outerRing, holeRings) {
  const allPoints = outerRing.concat(...holeRings);
  const cartesianPoints = allPoints.map(
    (point) => new Cesium.Cartesian2(point.x, point.y),
  );
  const holeStartIndices = [];
  let holeStart = outerRing.length;
  for (const hole of holeRings) {
    holeStartIndices.push(holeStart);
    holeStart += hole.length;
  }

  const indices = Cesium.PolygonPipeline.triangulate(
    cartesianPoints,
    holeStartIndices.length > 0 ? holeStartIndices : undefined,
  );

  if (
    !Array.isArray(indices) ||
    indices.length === 0 ||
    indices.length % 3 !== 0
  ) {
    throw createError(
      "Triangulator did not return a complete triangle index list",
    );
  }

  for (const index of indices) {
    if (!Number.isInteger(index) || index < 0 || index >= allPoints.length) {
      throw createError(`Triangulator returned invalid vertex index ${index}`);
    }
  }

  return indices;
}

function resolveTriangulateArguments(polygon, holes, options) {
  let resolvedPolygon = polygon;
  let resolvedHoles = holes;
  let resolvedOptions = options || {};

  if (
    polygon !== null &&
    typeof polygon === "object" &&
    !Array.isArray(polygon)
  ) {
    const specification = polygon;
    const outer = Array.isArray(specification.outer)
      ? specification.outer
      : Array.isArray(specification.points)
        ? specification.points
        : undefined;

    if (definedPoint(outer)) {
      resolvedPolygon = outer;
      resolvedHoles = specification.holes || [];
      if (Object.prototype.hasOwnProperty.call(specification, "validate")) {
        resolvedOptions = {
          ...resolvedOptions,
          validate: specification.validate,
        };
      }
    }
  }

  if (
    resolvedHoles !== null &&
    typeof resolvedHoles === "object" &&
    !Array.isArray(resolvedHoles)
  ) {
    resolvedOptions = { ...resolvedOptions, ...resolvedHoles };
    resolvedHoles = resolvedOptions.holes || [];
  }

  if (!Array.isArray(resolvedHoles)) {
    throw createError("Holes must be an array of polygon rings");
  }

  return {
    polygon: resolvedPolygon,
    holes: resolvedHoles,
    options: resolvedOptions,
  };
}

/**
 * Triangulate a simple concave polygon and optional holes.
 *
 * The returned array is a flat list of triangle indices into the normalized
 * vertex list. The outer ring indices come first, followed by the hole rings
 * in the order supplied.
 *
 * @param {Array<Array<Number>|{x:Number,y:Number}|Cesium.Cartesian2>|Object} polygon
 *   Outer polygon boundary, or `{ outer, holes, validate }`.
 * @param {Array<Array<Array<Number>|{x:Number,y:Number}|Cesium.Cartesian2>>|Object} [holes]
 *   Disjoint hole boundaries, or `{ holes, validate }`.
 * @param {Object} [options]
 * @param {Boolean} [options.validate=true] Validate boundaries before triangulation.
 * @returns {Number[]} Flat triangle indices.
 */
function triangulatePolygon(polygon, holes = [], options = {}) {
  const resolved = resolveTriangulateArguments(polygon, holes, options);
  const outerRing = normalizeRing(resolved.polygon, "Polygon");
  const holeRings = resolved.holes.map((hole, index) =>
    normalizeRing(hole, `Hole ${index + 1}`),
  );

  if (resolved.options.validate !== false) {
    validateRings(outerRing, holeRings);
  }

  return triangulateRings(outerRing, holeRings);
}

/**
 * Triangulate and return a structured result instead of throwing for invalid
 * boundaries.
 *
 * @returns {{ok:Boolean, indices?:Number[], error?:PolygonTriangulationError}}
 */
function tryTriangulatePolygon(polygon, holes, options) {
  try {
    return {
      ok: true,
      indices: triangulatePolygon(polygon, holes, options),
    };
  } catch (error) {
    return { ok: false, error };
  }
}

class PolygonTriangulator {
  static triangulate(polygon, holes, options) {
    return triangulatePolygon(polygon, holes, options);
  }

  static tryTriangulate(polygon, holes, options) {
    return tryTriangulatePolygon(polygon, holes, options);
  }

  static normalizeRing(ring, label) {
    return normalizeRing(ring, label);
  }

  static validateRings(outerRing, holeRings) {
    return validateRings(outerRing, holeRings);
  }

  triangulate(polygon, holes, options) {
    return PolygonTriangulator.triangulate(polygon, holes, options);
  }

  tryTriangulate(polygon, holes, options) {
    return PolygonTriangulator.tryTriangulate(polygon, holes, options);
  }
}

module.exports = triangulatePolygon;
module.exports.triangulatePolygon = triangulatePolygon;
module.exports.triangulate = triangulatePolygon;
module.exports.tryTriangulatePolygon = tryTriangulatePolygon;
module.exports.PolygonTriangulator = PolygonTriangulator;
module.exports.PolygonTriangulation = PolygonTriangulator;
module.exports.PolygonTriangulationError = PolygonTriangulationError;
