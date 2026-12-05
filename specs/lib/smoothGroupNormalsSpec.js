"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const Cesium = require("cesium");
const clone = Cesium.clone;
const Cartesian3 = Cesium.Cartesian3;
const CesiumMath = Cesium.Math;

const loadObj = require("../../lib/loadObj");
const obj2gltf = require("../../lib/obj2gltf");
const {
  parseSmoothingGroup,
  mergeSmoothGroupNormals,
} = require("../../lib/smoothGroupNormals");

const hardGroupsObjPath = "specs/data/smooth-groups/box-hard-groups.obj";
const smoothGroupObjPath = "specs/data/smooth-groups/box-smooth-group.obj";
const uvSeamObjPath = "specs/data/smooth-groups/uv-seam-smooth.obj";
const explicitNormalsObjPath =
  "specs/data/smooth-groups/box-explicit-normals.obj";
const boxNormalsObjPath = "specs/data/box-normals/box-normals.obj";

let options;

beforeEach(() => {
  options = clone(obj2gltf.defaults);
  options.overridingTextures = {};
  options.logger = () => {};
});

function getPrimitive(data) {
  return data.nodes[0].meshes[0].primitives[0];
}

function getPosition(primitive, vertexIndex) {
  return Cartesian3.fromElements(
    primitive.positions.get(vertexIndex * 3),
    primitive.positions.get(vertexIndex * 3 + 1),
    primitive.positions.get(vertexIndex * 3 + 2),
  );
}

function getNormal(primitive, vertexIndex) {
  return Cartesian3.fromElements(
    primitive.normals.get(vertexIndex * 3),
    primitive.normals.get(vertexIndex * 3 + 1),
    primitive.normals.get(vertexIndex * 3 + 2),
  );
}

function expectVectorClose(actual, expected, epsilon = CesiumMath.EPSILON5) {
  const expectedVector = Cartesian3.fromArray(expected);
  expect(Cartesian3.distance(actual, expectedVector)).toBeLessThan(epsilon);
}

function triangleNormal(primitive, indexOffset, result) {
  const vertexA = primitive.indices.get(indexOffset);
  const vertexB = primitive.indices.get(indexOffset + 1);
  const vertexC = primitive.indices.get(indexOffset + 2);
  const a = getPosition(primitive, vertexA);
  const b = getPosition(primitive, vertexB);
  const c = getPosition(primitive, vertexC);
  const ab = Cartesian3.subtract(b, a, new Cartesian3());
  const ac = Cartesian3.subtract(c, a, new Cartesian3());
  return Cartesian3.normalize(Cartesian3.cross(ab, ac, result), result);
}

describe("smoothGroupNormals", () => {
  it("parses OBJ smoothing group tokens", () => {
    expect(parseSmoothingGroup("s off")).toBe(0);
    expect(parseSmoothingGroup("s 0")).toBe(0);
    expect(parseSmoothingGroup("s 1")).toBe(1);
    expect(parseSmoothingGroup("s 42")).toBe(42);
    expect(parseSmoothingGroup("s on")).toBe(1);
    expect(parseSmoothingGroup("s")).toBe(1);
    expect(parseSmoothingGroup("s 1 # comment")).toBe(1);
    expect(parseSmoothingGroup("s invalid")).toBe(0);
  });

  it("does not merge normals across smoothing groups", () => {
    const result = mergeSmoothGroupNormals({
      positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
      indices: [0, 1, 2, 0, 3, 1],
      smoothingGroups: [1, 2],
    });

    expect(result.indices).toEqual([0, 1, 2, 3, 4, 5]);
    expectVectorClose(Cartesian3.fromArray(result.normals, 0), [0, 0, 1]);
    expectVectorClose(Cartesian3.fromArray(result.normals, 9), [0, 1, 0]);
  });

  it("merges normals from the same smoothing group", () => {
    const result = mergeSmoothGroupNormals({
      positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
      indices: [0, 1, 2, 0, 3, 1],
      smoothingGroups: [1, 1],
    });

    expect(result.indices).toEqual([0, 1, 2, 0, 3, 1]);
    const diagonal = 1 / Math.sqrt(2);
    expectVectorClose(Cartesian3.fromArray(result.normals, 0), [
      0,
      diagonal,
      diagonal,
    ]);
  });

  it("keeps group zero faces flat across triangulated corners", () => {
    const result = mergeSmoothGroupNormals({
      positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
      indices: [0, 1, 2, 0, 2, 3],
      smoothingGroups: [0, 0],
      triangleFaceIds: [3, 3],
    });

    expect(result.positions.length).toBe(12);
    expect(result.normals.length).toBe(12);
    expect(result.indices).toEqual([0, 1, 2, 0, 2, 3]);
    for (let vertexIndex = 0; vertexIndex < 4; ++vertexIndex) {
      expectVectorClose(
        Cartesian3.fromArray(result.normals, vertexIndex * 3),
        [0, 0, 1],
      );
    }
  });

  it("keeps box edges sharp when adjacent faces use different groups", async () => {
    const data = await loadObj(hardGroupsObjPath, options);
    const primitive = getPrimitive(data);

    expect(primitive.positions.length / 3).toBe(24);
    expect(primitive.normals.length / 3).toBe(24);
    expect(primitive.indices.length).toBe(36);

    const scratchNormal = new Cartesian3();
    for (let i = 0; i < primitive.indices.length; i += 3) {
      const expectedNormal = triangleNormal(primitive, i, scratchNormal);
      for (let corner = 0; corner < 3; ++corner) {
        const vertexIndex = primitive.indices.get(i + corner);
        expectVectorClose(
          getNormal(primitive, vertexIndex),
          [expectedNormal.x, expectedNormal.y, expectedNormal.z],
          CesiumMath.EPSILON5,
        );
      }
    }
  });

  it("averages all cube face normals in one smoothing group", async () => {
    const data = await loadObj(smoothGroupObjPath, options);
    const primitive = getPrimitive(data);

    expect(primitive.positions.length / 3).toBe(8);
    expect(primitive.normals.length / 3).toBe(8);

    const diagonal = 1 / Math.sqrt(3);
    for (let i = 0; i < primitive.positions.length / 3; ++i) {
      const position = getPosition(primitive, i);
      const expected = [
        Math.sign(position.x) * diagonal,
        Math.sign(position.y) * diagonal,
        Math.sign(position.z) * diagonal,
      ];
      expectVectorClose(getNormal(primitive, i), expected);
    }
  });

  it("propagates one merged normal across UV-split seam vertices", async () => {
    const data = await loadObj(uvSeamObjPath, options);
    const primitive = getPrimitive(data);

    expect(primitive.positions.length / 3).toBe(8);
    expect(primitive.uvs.length / 2).toBe(8);

    const seamNormals = [];
    for (let i = 0; i < primitive.positions.length / 3; ++i) {
      const position = getPosition(primitive, i);
      if (
        Cartesian3.equalsEpsilon(position, Cartesian3.ZERO, CesiumMath.EPSILON5)
      ) {
        seamNormals.push(getNormal(primitive, i));
      }
    }

    expect(seamNormals.length).toBe(2);
    const seamNormal = [-1 / Math.sqrt(2), 0, 1 / Math.sqrt(2)];
    for (const normal of seamNormals) {
      expectVectorClose(normal, seamNormal);
    }
    expect(seamNormals[0]).toEqual(seamNormals[1]);
  });

  it("preserves explicit normals when smoothing groups are declared", async () => {
    const smoothedData = await loadObj(explicitNormalsObjPath, options);
    const referenceData = await loadObj(boxNormalsObjPath, options);
    const smoothed = getPrimitive(smoothedData);
    const reference = getPrimitive(referenceData);

    expect(smoothed.normals.length).toBe(reference.normals.length);
    for (let i = 0; i < smoothed.normals.length; ++i) {
      expect(smoothed.normals.get(i)).toBe(reference.normals.get(i));
    }
  });

  it("produces order-independent merged normals", async () => {
    const originalData = await loadObj(hardGroupsObjPath, options);
    const originalSignature = getGeometrySignature(getPrimitive(originalData));

    const originalText = fs.readFileSync(hardGroupsObjPath, "utf8");
    const lines = originalText.split("\n");
    const headerLines = [];
    const faceBlocks = [];
    for (let i = 0; i < lines.length; ++i) {
      if (/^[#ov]/.test(lines[i])) {
        headerLines.push(lines[i]);
      } else if (/^s\s+\d+/.test(lines[i]) && lines[i + 1].startsWith("f ")) {
        faceBlocks.push(`${lines[i]}\n${lines[i + 1]}`);
        ++i;
      }
    }
    faceBlocks.reverse();

    const reversedPath = path.join(
      os.tmpdir(),
      `smooth-groups-reversed-${process.pid}-${Date.now()}.obj`,
    );
    fs.writeFileSync(
      reversedPath,
      `${headerLines.join("\n")}\n${faceBlocks.join("\n")}\n`,
    );

    try {
      const reversedData = await loadObj(reversedPath, options);
      const reversedSignature = getGeometrySignature(
        getPrimitive(reversedData),
      );
      expect(reversedSignature).toEqual(originalSignature);
    } finally {
      fs.unlinkSync(reversedPath);
    }
  });

  it("adds merged normals to the glTF primitive", async () => {
    const gltf = await obj2gltf(hardGroupsObjPath, options);
    const gltfPrimitive = gltf.meshes[0].primitives[0];

    expect(gltf.accessors[gltfPrimitive.attributes.POSITION].count).toBe(24);
    expect(gltf.accessors[gltfPrimitive.attributes.NORMAL].count).toBe(24);
  });
});

function getGeometrySignature(primitive) {
  const rows = [];
  for (let i = 0; i < primitive.normals.length / 3; ++i) {
    const position = getPosition(primitive, i);
    const normal = getNormal(primitive, i);
    rows.push(
      [position.x, position.y, position.z, normal.x, normal.y, normal.z]
        .map((value) => Number(value.toFixed(6)))
        .join("|"),
    );
  }
  return rows.sort();
}
