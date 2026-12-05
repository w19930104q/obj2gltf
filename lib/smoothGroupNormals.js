"use strict";

module.exports = {
  parseSmoothingGroup,
  mergeSmoothGroupNormals,
};

const FALLBACK_NORMAL = { x: 0, y: 0, z: 1 };

function getArrayValue(array, index) {
  if (
    array !== undefined &&
    array !== null &&
    typeof array.get === "function"
  ) {
    return array.get(index);
  }
  return array[index];
}

function normalizeVector(x, y, z) {
  const lengthSquared = x * x + y * y + z * z;
  if (lengthSquared < 1e-20) {
    return { x: FALLBACK_NORMAL.x, y: FALLBACK_NORMAL.y, z: FALLBACK_NORMAL.z };
  }
  const inverseLength = 1 / Math.sqrt(lengthSquared);
  return {
    x: x * inverseLength,
    y: y * inverseLength,
    z: z * inverseLength,
  };
}

/**
 * Parse an OBJ smoothing group value. `off`, `0`, and an empty value disable
 * smoothing. A bare `s` line enables the default smoothing group.
 *
 * @param {String} line The OBJ smoothing line or its first token.
 * @returns {Number} The smoothing group number, or `0` when smoothing is off.
 *
 * @private
 */
function parseSmoothingGroup(line) {
  const match = /^s(?:\s+(\S+))?/i.exec(String(line).trim());
  if (!match || match[1] === undefined) {
    return 1;
  }

  const token = match[1];
  const normalizedToken = token.toLowerCase();
  if (normalizedToken === "off" || normalizedToken === "0") {
    return 0;
  }
  if (normalizedToken === "on") {
    return 1;
  }

  const group = Number.parseInt(token, 10);
  return Number.isInteger(group) && group > 0 ? group : 0;
}

/**
 * Merge triangle normals into smoothing-group vertex normals.
 *
 * A nonzero group shares normal contributions between corners that refer to
 * the same source position and group. Corners with different UV coordinates
 * remain separate output vertices, but receive the same merged normal when
 * they share a position and smoothing group. Group `0` is treated as flat
 * shading, so every triangle corner keeps its geometric face normal.
 *
 * The input arrays may be plain arrays or ArrayStorage-like objects with a
 * `get(index)` method. The returned arrays are plain arrays so callers can
 * store them in their typed-array containers.
 *
 * @param {Object} options
 * @param {Array|Object} options.positions Position components, three per vertex.
 * @param {Array|Object} options.indices Triangle indices, three per triangle.
 * @param {Array<Number>} options.smoothingGroups Smoothing group per triangle.
 * @param {Array<Number>} [options.triangleFaceIds] Original OBJ face ID per triangle.
 * @param {Array|Object} [options.uvs] UV components, two per vertex.
 * @param {Array<Number>} [options.positionIndices] Source OBJ position index per output vertex.
 * @returns {Object} The rebuilt positions, normals, optional UVs, and indices.
 *
 * @private
 */
function mergeSmoothGroupNormals(options) {
  const positions = options.positions;
  const uvs = options.uvs;
  const indices = options.indices;
  const smoothingGroups = options.smoothingGroups;
  const triangleFaceIds = options.triangleFaceIds;
  const positionIndices = options.positionIndices;

  const vertexCount = Math.floor(positions.length / 3);
  const triangleCount = Math.floor(indices.length / 3);
  const hasUvs =
    uvs !== undefined && uvs !== null && uvs.length >= vertexCount * 2;

  function getPositionComponent(vertexIndex, component) {
    return getArrayValue(positions, vertexIndex * 3 + component);
  }

  function getUvComponent(vertexIndex, component) {
    return getArrayValue(uvs, vertexIndex * 2 + component);
  }

  function getIndex(index) {
    return getArrayValue(indices, index);
  }

  function getPositionKey(vertexIndex) {
    if (
      Array.isArray(positionIndices) &&
      positionIndices[vertexIndex] !== undefined
    ) {
      return `obj-position-${positionIndices[vertexIndex]}`;
    }
    return [
      getPositionComponent(vertexIndex, 0),
      getPositionComponent(vertexIndex, 1),
      getPositionComponent(vertexIndex, 2),
    ].join(",");
  }

  const faceNormals = new Array(triangleCount);
  for (let triangleIndex = 0; triangleIndex < triangleCount; ++triangleIndex) {
    const indexOffset = triangleIndex * 3;
    const vertexA = getIndex(indexOffset);
    const vertexB = getIndex(indexOffset + 1);
    const vertexC = getIndex(indexOffset + 2);

    const ax = getPositionComponent(vertexA, 0);
    const ay = getPositionComponent(vertexA, 1);
    const az = getPositionComponent(vertexA, 2);
    const bx = getPositionComponent(vertexB, 0);
    const by = getPositionComponent(vertexB, 1);
    const bz = getPositionComponent(vertexB, 2);
    const cx = getPositionComponent(vertexC, 0);
    const cy = getPositionComponent(vertexC, 1);
    const cz = getPositionComponent(vertexC, 2);

    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;

    const normalX = aby * acz - abz * acy;
    const normalY = abz * acx - abx * acz;
    const normalZ = abx * acy - aby * acx;
    faceNormals[triangleIndex] = normalizeVector(normalX, normalY, normalZ);
  }

  const outputPositions = [];
  const outputUvs = [];
  const outputNormalReferences = [];
  const outputIndices = [];
  const vertexBySplitKey = new Map();
  const flatVertexByFaceCornerKey = new Map();
  const normalBuckets = new Map();
  const contributedFaceBuckets = new Set();

  function appendVertex(oldVertex, normalReference) {
    const newVertexIndex = outputPositions.length / 3;
    outputPositions.push(
      getPositionComponent(oldVertex, 0),
      getPositionComponent(oldVertex, 1),
      getPositionComponent(oldVertex, 2),
    );

    if (hasUvs) {
      outputUvs.push(
        getUvComponent(oldVertex, 0),
        getUvComponent(oldVertex, 1),
      );
    }

    outputNormalReferences.push(normalReference);
    return newVertexIndex;
  }

  for (let triangleIndex = 0; triangleIndex < triangleCount; ++triangleIndex) {
    const groupValue = smoothingGroups[triangleIndex];
    const group = Number.isInteger(groupValue) ? groupValue : 0;
    const faceNormal = faceNormals[triangleIndex];
    const faceId = Array.isArray(triangleFaceIds)
      ? triangleFaceIds[triangleIndex]
      : triangleIndex;
    const indexOffset = triangleIndex * 3;

    for (let corner = 0; corner < 3; ++corner) {
      const oldVertex = getIndex(indexOffset + corner);
      let newVertexIndex;

      if (group === 0) {
        // Smoothing group zero is the explicit hard-edge state.
        const flatVertexKey = `${faceId}\u0000${oldVertex}`;
        newVertexIndex = flatVertexByFaceCornerKey.get(flatVertexKey);
        if (newVertexIndex === undefined) {
          newVertexIndex = appendVertex(oldVertex, {
            type: "face",
            normal: faceNormal,
          });
          flatVertexByFaceCornerKey.set(flatVertexKey, newVertexIndex);
        }
      } else {
        const positionKey = getPositionKey(oldVertex);
        const bucketKey = `${group}\u0000${positionKey}`;
        const splitKey = `${oldVertex}\u0000${group}`;
        const contributionKey = `${faceId}\u0000${bucketKey}`;

        newVertexIndex = vertexBySplitKey.get(splitKey);
        if (newVertexIndex === undefined) {
          newVertexIndex = appendVertex(oldVertex, {
            type: "group",
            bucketKey,
          });
          vertexBySplitKey.set(splitKey, newVertexIndex);
        }

        if (!normalBuckets.has(bucketKey)) {
          normalBuckets.set(bucketKey, { x: 0, y: 0, z: 0 });
        }

        const bucket = normalBuckets.get(bucketKey);
        // A triangulated polygon can contain several triangles at the same
        // original corner. Count the source face once at that position.
        if (!contributedFaceBuckets.has(contributionKey)) {
          contributedFaceBuckets.add(contributionKey);
          bucket.x += faceNormal.x;
          bucket.y += faceNormal.y;
          bucket.z += faceNormal.z;
        }
      }

      outputIndices.push(newVertexIndex);
    }
  }

  const outputNormals = new Array(outputNormalReferences.length * 3);
  for (
    let vertexIndex = 0;
    vertexIndex < outputNormalReferences.length;
    ++vertexIndex
  ) {
    const reference = outputNormalReferences[vertexIndex];
    let normal;
    if (reference.type === "face") {
      normal = reference.normal;
    } else {
      const bucket = normalBuckets.get(reference.bucketKey);
      normal = normalizeVector(bucket.x, bucket.y, bucket.z);
    }

    outputNormals[vertexIndex * 3] = normal.x;
    outputNormals[vertexIndex * 3 + 1] = normal.y;
    outputNormals[vertexIndex * 3 + 2] = normal.z;
  }

  return {
    positions: outputPositions,
    normals: outputNormals,
    uvs: hasUvs ? outputUvs : undefined,
    indices: outputIndices,
  };
}
