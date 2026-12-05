"use strict";
const Cesium = require("cesium");
const fsExtra = require("fs-extra");
const os = require("os");
const path = require("path");
const loadMtl = require("../../lib/loadMtl");
const loadTexture = require("../../lib/loadTexture");
const obj2gltf = require("../../lib/obj2gltf");
const Texture = require("../../lib/Texture");

const clone = Cesium.clone;
const defined = Cesium.defined;

let scalarMaterialDirectory;

function createScalarMaterial(d, tr) {
  return `newmtl Material
Kd 0.5 0.5 0.5
${defined(d) ? `d ${d}\n` : ""}${defined(tr) ? `Tr ${tr}\n` : ""}`;
}

function createTexture(pixels, width, height, name) {
  const texture = new Texture();
  texture.name = name;
  texture.extension = ".png";
  texture.pixels = pixels;
  texture.width = width;
  texture.height = height;
  return texture;
}

async function loadScalarMaterial(contents, materialOptions) {
  scalarMaterialDirectory = fsExtra.mkdtempSync(
    path.join(os.tmpdir(), "obj2gltf-mtl-"),
  );
  const mtlPath = path.join(scalarMaterialDirectory, "material.mtl");
  await fsExtra.writeFile(mtlPath, contents);
  return loadMtl(mtlPath, materialOptions);
}

const coloredMaterialPath = "specs/data/box/box.mtl";
const texturedMaterialPath =
  "specs/data/box-complex-material/box-complex-material.mtl";
const texturedWithOptionsMaterialPath =
  "specs/data/box-texture-options/box-texture-options.mtl";
const multipleMaterialsPath =
  "specs/data/box-multiple-materials/box-multiple-materials.mtl";
const externalMaterialPath =
  "specs/data/box-external-resources/box-external-resources.mtl";
const resourcesInRootMaterialPath =
  "specs/data/box-resources-in-root/box-resources-in-root.mtl";
const externalInRootMaterialPath =
  "specs/data/box-external-resources-in-root/box-external-resources-in-root.mtl";
const transparentMaterialPath =
  "specs/data/box-transparent/box-transparent.mtl";
const sharedTexturesMaterialPath =
  "specs/data/box-shared-textures/box-shared-textures.mtl";
const sharedTexturesMaterial2Path =
  "specs/data/box-shared-textures-2/box-shared-textures-2.mtl";

const diffuseTexturePath = "specs/data/box-textured/cesium.png";
const transparentDiffuseTexturePath =
  "specs/data/box-complex-material/diffuse.png";
const alphaTexturePath = "specs/data/box-complex-material-alpha/alpha.png";
const ambientTexturePath = "specs/data/box-complex-material/ambient.gif";
const normalTexturePath = "specs/data/box-complex-material/bump.png";
const emissiveTexturePath = "specs/data/box-complex-material/emission.jpg";
const specularTexturePath = "specs/data/box-complex-material/specular.jpeg";
const specularShininessTexturePath =
  "specs/data/box-complex-material/shininess.png";

let diffuseTexture;
let transparentDiffuseTexture;
let alphaTexture;
let ambientTexture;
let normalTexture;
let emissiveTexture;
let specularTexture;
let specularShininessTexture;

const checkTransparencyOptions = {
  checkTransparency: true,
};
const decodeOptions = {
  decode: true,
};

let options;

describe("loadMtl", () => {
  beforeAll(async () => {
    diffuseTexture = await loadTexture(diffuseTexturePath, decodeOptions);
    transparentDiffuseTexture = await loadTexture(
      transparentDiffuseTexturePath,
      checkTransparencyOptions,
    );
    alphaTexture = await loadTexture(alphaTexturePath, decodeOptions);
    ambientTexture = await loadTexture(ambientTexturePath);
    normalTexture = await loadTexture(normalTexturePath);
    emissiveTexture = await loadTexture(emissiveTexturePath);
    specularTexture = await loadTexture(specularTexturePath, decodeOptions);
    specularShininessTexture = await loadTexture(
      specularShininessTexturePath,
      decodeOptions,
    );
  });

  beforeEach(() => {
    options = clone(obj2gltf.defaults);
    options.overridingTextures = {};
    options.logger = () => {};
  });

  afterEach(() => {
    if (defined(scalarMaterialDirectory)) {
      fsExtra.removeSync(scalarMaterialDirectory);
      scalarMaterialDirectory = undefined;
    }
  });

  it("loads mtl", async () => {
    options.metallicRoughness = true;
    const materials = await loadMtl(coloredMaterialPath, options);
    expect(materials.length).toBe(1);
    const material = materials[0];
    const pbr = material.pbrMetallicRoughness;
    expect(pbr.baseColorTexture).toBeUndefined();
    expect(pbr.metallicRoughnessTexture).toBeUndefined();
    expect(pbr.baseColorFactor).toEqual([0.64, 0.64, 0.64, 1.0]);
    expect(pbr.metallicFactor).toBe(0.5);
    expect(pbr.roughnessFactor).toBe(96.078431);
    expect(material.name).toBe("Material");
    expect(material.emissiveTexture).toBeUndefined();
    expect(material.normalTexture).toBeUndefined();
    expect(material.ambientTexture).toBeUndefined();
    expect(material.emissiveFactor).toEqual([0.0, 0.0, 0.1]);
    expect(material.alphaMode).toBe("OPAQUE");
    expect(material.doubleSided).toBe(false);
  });

  it("loads mtl with textures", async () => {
    options.metallicRoughness = true;
    const materials = await loadMtl(texturedMaterialPath, options);
    expect(materials.length).toBe(1);
    const material = materials[0];
    const pbr = material.pbrMetallicRoughness;
    expect(pbr.baseColorTexture).toBeDefined();
    expect(pbr.metallicRoughnessTexture).toBeDefined();
    expect(pbr.baseColorFactor).toEqual([1.0, 1.0, 1.0, 0.9]);
    expect(pbr.metallicFactor).toBe(1.0);
    expect(pbr.roughnessFactor).toBe(1.0);
    expect(material.name).toBe("Material");
    expect(material.emissiveTexture).toBeDefined();
    expect(material.normalTexture).toBeDefined();
    expect(material.occlusionTexture).toBeDefined();
    expect(material.emissiveFactor).toEqual([1.0, 1.0, 1.0]);
    expect(material.alphaMode).toBe("BLEND");
    expect(material.doubleSided).toBe(true);
  });

  it("loads mtl with textures having options", async () => {
    options.metallicRoughness = true;
    const materials = await loadMtl(texturedWithOptionsMaterialPath, options);
    expect(materials.length).toBe(1);
    const material = materials[0];
    const pbr = material.pbrMetallicRoughness;
    expect(pbr.baseColorTexture).toBeDefined();
    expect(pbr.metallicRoughnessTexture).toBeDefined();
    expect(pbr.baseColorFactor).toEqual([1.0, 1.0, 1.0, 0.9]);
    expect(pbr.metallicFactor).toBe(1.0);
    expect(pbr.roughnessFactor).toBe(1.0);
    expect(material.name).toBe("Material");
    expect(material.emissiveTexture).toBeDefined();
    expect(material.normalTexture).toBeDefined();
    expect(material.occlusionTexture).toBeDefined();
    expect(material.emissiveFactor).toEqual([1.0, 1.0, 1.0]);
    expect(material.alphaMode).toBe("BLEND");
    expect(material.doubleSided).toBe(true);
  });

  it("loads mtl with multiple materials", async () => {
    options.metallicRoughness = true;
    const materials = await loadMtl(multipleMaterialsPath, options);
    expect(materials.length).toBe(3);
    expect(materials[0].name).toBe("Blue");
    expect(materials[0].pbrMetallicRoughness.baseColorFactor).toEqual([
      0.0, 0.0, 0.64, 1.0,
    ]);
    expect(materials[1].name).toBe("Green");
    expect(materials[1].pbrMetallicRoughness.baseColorFactor).toEqual([
      0.0, 0.64, 0.0, 1.0,
    ]);
    expect(materials[2].name).toBe("Red");
    expect(materials[2].pbrMetallicRoughness.baseColorFactor).toEqual([
      0.64, 0.0, 0.0, 1.0,
    ]);
  });

  it("sets overriding textures", async () => {
    spyOn(fsExtra, "readFile").and.callThrough();
    options.overridingTextures = {
      metallicRoughnessOcclusionTexture: alphaTexturePath,
      baseColorTexture: alphaTexturePath,
      emissiveTexture: emissiveTexturePath,
    };
    const materials = await loadMtl(texturedMaterialPath, options);
    const material = materials[0];
    const pbr = material.pbrMetallicRoughness;
    expect(pbr.baseColorTexture.name).toBe("alpha");
    expect(pbr.metallicRoughnessTexture.name).toBe("alpha");
    expect(material.emissiveTexture.name).toBe("emission");
    expect(material.normalTexture.name).toBe("bump");
    expect(fsExtra.readFile.calls.count()).toBe(3);
  });

  it("loads texture outside of the mtl directory", async () => {
    const materials = await loadMtl(externalMaterialPath, options);
    const material = materials[0];
    const baseColorTexture = material.pbrMetallicRoughness.baseColorTexture;
    expect(baseColorTexture.source).toBeDefined();
    expect(baseColorTexture.name).toBe("cesium");
  });

  it("does not load texture outside of the mtl directory when secure is true", async () => {
    const spy = jasmine.createSpy("logger");
    options.logger = spy;
    options.secure = true;

    const materials = await loadMtl(externalMaterialPath, options);
    const material = materials[0];
    const baseColorTexture = material.pbrMetallicRoughness.baseColorTexture;
    expect(baseColorTexture).toBeUndefined();
    expect(
      spy.calls
        .argsFor(0)[0]
        .indexOf(
          "Texture file is outside of the mtl directory and the secure flag is true. Attempting to read the texture file from within the obj directory instead",
        ) >= 0,
    ).toBe(true);
    expect(spy.calls.argsFor(1)[0].indexOf("ENOENT") >= 0).toBe(true);
    expect(
      spy.calls.argsFor(2)[0].indexOf("Could not read texture file") >= 0,
    ).toBe(true);
  });

  it("loads textures from root directory when the texture paths do not exist", async () => {
    const materials = await loadMtl(resourcesInRootMaterialPath, options);
    const material = materials[0];
    const baseColorTexture = material.pbrMetallicRoughness.baseColorTexture;
    expect(baseColorTexture.source).toBeDefined();
    expect(baseColorTexture.name).toBe("cesium");
  });

  it("loads textures from root directory when texture is outside of the mtl directory and secure is true", async () => {
    options.secure = true;

    const materials = await loadMtl(externalInRootMaterialPath, options);
    const material = materials[0];
    const baseColorTexture = material.pbrMetallicRoughness.baseColorTexture;
    expect(baseColorTexture.source).toBeDefined();
    expect(baseColorTexture.name).toBe("cesium");
  });

  it("uses d as opacity", async () => {
    const materials = await loadScalarMaterial(
      createScalarMaterial(0.25, 0.0),
      options,
    );
    expect(materials.length).toBe(1);
    expect(materials[0].pbrMetallicRoughness.baseColorFactor[3]).toBe(0.25);
    expect(materials[0].alphaMode).toBe("BLEND");
    expect(materials[0].doubleSided).toBe(true);
  });

  it("uses Tr as transparency", async () => {
    const materials = await loadScalarMaterial(
      createScalarMaterial(undefined, 0.25),
      options,
    );
    expect(materials[0].pbrMetallicRoughness.baseColorFactor[3]).toBe(0.75);
    expect(materials[0].alphaMode).toBe("BLEND");
    expect(materials[0].doubleSided).toBe(true);
  });

  it("uses opacity when both d and Tr are specified", async () => {
    const materials = await loadScalarMaterial(
      createScalarMaterial(0.4, 0.5),
      options,
    );
    expect(materials[0].pbrMetallicRoughness.baseColorFactor[3]).toBe(0.4);
    expect(materials[0].alphaMode).toBe("BLEND");
    expect(materials[0].doubleSided).toBe(true);
  });

  it("preserves fully transparent materials", async () => {
    const materials = await loadMtl(transparentMaterialPath, options);
    expect(materials.length).toBe(1);
    const material = materials[0];
    const pbr = material.pbrMetallicRoughness;
    expect(pbr.baseColorTexture).toBeUndefined();
    expect(pbr.metallicRoughnessTexture).toBeUndefined();
    expect(pbr.baseColorFactor[3]).toEqual(0.0);
    expect(material.alphaMode).toBe("BLEND");
    expect(material.doubleSided).toBe(true);
  });

  it("keeps the default traditional material to metallic roughness conversion", () => {
    const material = loadMtl._createMaterial(
      {
        specularColor: [0.5, 0.5, 0.5, 1.0],
        specularShininess: 200.0,
      },
      options,
    );
    const pbr = material.pbrMetallicRoughness;
    expect(pbr.metallicFactor).toBe(0.0);
    expect(pbr.roughnessFactor).toBeCloseTo(0.8, 10);
  });

  it("ambient texture is ignored if it is the same as the diffuse texture", async () => {
    const materials = await loadMtl(sharedTexturesMaterialPath, options);
    expect(materials.length).toBe(1);
    const material = materials[0];
    const pbr = material.pbrMetallicRoughness;
    expect(pbr.baseColorTexture).toBeDefined();
    expect(pbr.occlusionTexture).toBeUndefined();
  });

  it("texture referenced by specular is decoded", async () => {
    const materials = await loadMtl(sharedTexturesMaterialPath, options);
    expect(materials.length).toBe(1);
    const material = materials[0];
    const pbr = material.pbrMetallicRoughness;
    expect(pbr.baseColorTexture.pixels).toBeDefined();
    expect(pbr.baseColorTexture.source).toBeDefined();
    expect(pbr.metallicRoughnessTexture.pixels).toBeDefined();
    expect(pbr.metallicRoughnessTexture.source).toBeUndefined();
  });

  it("texture referenced by diffuse and emissive is not decoded", async () => {
    const materials = await loadMtl(sharedTexturesMaterial2Path, options);
    expect(materials.length).toBe(1);
    const material = materials[0];
    const pbr = material.pbrMetallicRoughness;
    expect(pbr.baseColorTexture).toBe(material.emissiveTexture);
    expect(pbr.baseColorTexture.pixels).toBeUndefined();
    expect(pbr.baseColorTexture.source).toBeDefined();
  });

  describe("metallicRoughness", () => {
    it("creates default material", () => {
      const material = loadMtl._createMaterial(undefined, options);
      const pbr = material.pbrMetallicRoughness;
      expect(pbr.baseColorTexture).toBeUndefined();
      expect(pbr.metallicRoughnessTexture).toBeUndefined();
      expect(pbr.baseColorFactor).toEqual([0.5, 0.5, 0.5, 1.0]);
      expect(pbr.metallicFactor).toBe(0.0); // No metallic
      expect(pbr.roughnessFactor).toBe(1.0); // Fully rough
      expect(material.emissiveTexture).toBeUndefined();
      expect(material.normalTexture).toBeUndefined();
      expect(material.ambientTexture).toBeUndefined();
      expect(material.emissiveFactor).toEqual([0.0, 0.0, 0.0]);
      expect(material.alphaMode).toBe("OPAQUE");
      expect(material.doubleSided).toBe(false);
    });

    it("creates material with textures", () => {
      options.metallicRoughness = true;

      const material = loadMtl._createMaterial(
        {
          diffuseTexture: diffuseTexture,
          ambientTexture: ambientTexture,
          normalTexture: normalTexture,
          emissiveTexture: emissiveTexture,
          specularTexture: specularTexture,
          specularShininessTexture: specularShininessTexture,
        },
        options,
      );

      const pbr = material.pbrMetallicRoughness;
      expect(pbr.baseColorTexture).toBeDefined();
      expect(pbr.metallicRoughnessTexture).toBeDefined();
      expect(pbr.baseColorFactor).toEqual([1.0, 1.0, 1.0, 1.0]);
      expect(pbr.metallicFactor).toBe(1.0);
      expect(pbr.roughnessFactor).toBe(1.0);
      expect(material.emissiveTexture).toBeDefined();
      expect(material.normalTexture).toBeDefined();
      expect(material.occlusionTexture).toBeDefined();
      expect(material.emissiveFactor).toEqual([1.0, 1.0, 1.0]);
      expect(material.alphaMode).toBe("OPAQUE");
      expect(material.doubleSided).toBe(false);
    });

    it("packs occlusion in metallic roughness texture", () => {
      options.metallicRoughness = true;
      options.packOcclusion = true;

      const material = loadMtl._createMaterial(
        {
          ambientTexture: alphaTexture,
          specularTexture: specularTexture,
          specularShininessTexture: specularShininessTexture,
        },
        options,
      );

      const pbr = material.pbrMetallicRoughness;
      expect(pbr.metallicRoughnessTexture).toBeDefined();
      expect(pbr.metallicRoughnessTexture).toBe(material.occlusionTexture);
    });

    it("does not create metallic roughness texture if decoded texture data is not available", () => {
      options.metallicRoughness = true;
      options.packOcclusion = true;

      const material = loadMtl._createMaterial(
        {
          ambientTexture: ambientTexture, // Is a .gif which can't be decoded
          specularTexture: specularTexture,
          specularShininessTexture: specularShininessTexture,
        },
        options,
      );

      const pbr = material.pbrMetallicRoughness;
      expect(pbr.metallicRoughnessTexture).toBeUndefined();
      expect(material.occlusionTexture).toBeUndefined();
    });

    it("sets material for transparent diffuse texture", () => {
      options.metallicRoughness = true;

      const material = loadMtl._createMaterial(
        {
          diffuseTexture: transparentDiffuseTexture,
        },
        options,
      );
      expect(material.alphaMode).toBe("BLEND");
      expect(material.doubleSided).toBe(true);
    });

    it("packs alpha texture in base color texture", () => {
      options.metallicRoughness = true;

      const material = loadMtl._createMaterial(
        {
          diffuseTexture: diffuseTexture,
          alphaTexture: alphaTexture,
        },
        options,
      );

      const pbr = material.pbrMetallicRoughness;
      expect(pbr.baseColorTexture).toBeDefined();

      let hasBlack = false;
      let hasWhite = false;
      const pixels = pbr.baseColorTexture.pixels;
      const pixelsLength = pixels.length / 4;
      for (let i = 0; i < pixelsLength; ++i) {
        const alpha = pixels[i * 4 + 3];
        hasBlack = hasBlack || alpha === 0;
        hasWhite = hasWhite || alpha === 255;
      }
      expect(hasBlack).toBe(true);
      expect(hasWhite).toBe(true);
      expect(pbr.baseColorFactor[3]).toEqual(1);
      expect(material.alphaMode).toBe("BLEND");
      expect(material.doubleSided).toBe(true);
    });

    it("packs the red channel of map_d in base color alpha", () => {
      options.metallicRoughness = true;

      const diffuse = createTexture(
        Buffer.from([10, 20, 30, 255, 40, 50, 60, 255]),
        2,
        1,
        "diffuse",
      );
      const alpha = createTexture(
        Buffer.from([0, 128, 255, 255, 255, 64, 32, 255]),
        2,
        1,
        "alpha",
      );

      const material = loadMtl._createMaterial(
        {
          diffuseTexture: diffuse,
          alphaTexture: alpha,
        },
        options,
      );

      const pixels = material.pbrMetallicRoughness.baseColorTexture.pixels;
      expect(pixels.slice(3, 4)).toEqual(Buffer.from([0]));
      expect(pixels.slice(7, 8)).toEqual(Buffer.from([255]));
    });

    it("packs the red channel of map_d when there is no diffuse texture", () => {
      options.metallicRoughness = true;

      const alpha = createTexture(
        Buffer.from([0, 128, 255, 255, 255, 64, 32, 255]),
        2,
        1,
        "alpha",
      );

      const material = loadMtl._createMaterial(
        {
          alphaTexture: alpha,
        },
        options,
      );

      const baseColorTexture = material.pbrMetallicRoughness.baseColorTexture;
      expect(baseColorTexture.name).toBe("alpha");
      expect(baseColorTexture.pixels.slice(0, 4)).toEqual(
        Buffer.from([255, 255, 255, 0]),
      );
      expect(baseColorTexture.pixels.slice(4, 8)).toEqual(
        Buffer.from([255, 255, 255, 255]),
      );
      expect(material.alphaMode).toBe("BLEND");
    });

    it("packs the red channel when diffuse and map_d use the same texture", () => {
      options.metallicRoughness = true;

      const material = loadMtl._createMaterial(
        {
          diffuseTexture: diffuseTexture,
          alphaTexture: diffuseTexture,
        },
        options,
      );

      const pbr = material.pbrMetallicRoughness;
      const pixels = pbr.baseColorTexture.pixels;
      for (let i = 0; i < pixels.length / 4; ++i) {
        expect(pixels[i * 4 + 3]).toBe(diffuseTexture.pixels[i * 4]);
      }
      expect(material.alphaMode).toBe("BLEND");
      expect(material.doubleSided).toBe(true);
    });

    it("uses doubleSidedMaterial option", () => {
      options.metallicRoughness = true;
      options.doubleSidedMaterial = true;

      const material = loadMtl._createMaterial(undefined, options);
      expect(material.doubleSided).toBe(true);
    });
  });

  describe("specularGlossiness", () => {
    it("creates default material", () => {
      options.specularGlossiness = true;
      const material = loadMtl._createMaterial(undefined, options);
      const pbr = material.extensions.KHR_materials_pbrSpecularGlossiness;
      expect(pbr.diffuseTexture).toBeUndefined();
      expect(pbr.specularGlossinessTexture).toBeUndefined();
      expect(pbr.diffuseFactor).toEqual([0.5, 0.5, 0.5, 1.0]);
      expect(pbr.specularFactor).toEqual([0.0, 0.0, 0.0]); // No specular color
      expect(pbr.glossinessFactor).toEqual(0.0); // Rough surface
      expect(material.emissiveTexture).toBeUndefined();
      expect(material.normalTexture).toBeUndefined();
      expect(material.occlusionTexture).toBeUndefined();
      expect(material.emissiveFactor).toEqual([0.0, 0.0, 0.0]);
      expect(material.alphaMode).toBe("OPAQUE");
      expect(material.doubleSided).toBe(false);
    });

    it("creates material with textures", () => {
      options.specularGlossiness = true;

      const material = loadMtl._createMaterial(
        {
          diffuseTexture: diffuseTexture,
          ambientTexture: ambientTexture,
          normalTexture: normalTexture,
          emissiveTexture: emissiveTexture,
          specularTexture: specularTexture,
          specularShininessTexture: specularShininessTexture,
        },
        options,
      );

      const pbr = material.extensions.KHR_materials_pbrSpecularGlossiness;
      expect(pbr.diffuseTexture).toBeDefined();
      expect(pbr.specularGlossinessTexture).toBeDefined();
      expect(pbr.diffuseFactor).toEqual([1.0, 1.0, 1.0, 1.0]);
      expect(pbr.specularFactor).toEqual([1.0, 1.0, 1.0]);
      expect(pbr.glossinessFactor).toEqual(1.0);
      expect(material.emissiveTexture).toBeDefined();
      expect(material.normalTexture).toBeDefined();
      expect(material.occlusionTexture).toBeDefined();
      expect(material.emissiveFactor).toEqual([1.0, 1.0, 1.0]);
      expect(material.alphaMode).toBe("OPAQUE");
      expect(material.doubleSided).toBe(false);
    });

    it("does not create specular glossiness texture if decoded texture data is not available", () => {
      options.specularGlossiness = true;

      const material = loadMtl._createMaterial(
        {
          specularTexture: ambientTexture, // Is a .gif which can't be decoded
          specularShininessTexture: specularShininessTexture,
        },
        options,
      );

      const pbr = material.extensions.KHR_materials_pbrSpecularGlossiness;
      expect(pbr.specularGlossinessTexture).toBeUndefined();
    });

    it("sets material for transparent diffuse texture", () => {
      options.specularGlossiness = true;

      const material = loadMtl._createMaterial(
        {
          diffuseTexture: transparentDiffuseTexture,
        },
        options,
      );

      expect(material.alphaMode).toBe("BLEND");
      expect(material.doubleSided).toBe(true);
    });

    it("packs alpha texture in diffuse texture", () => {
      options.specularGlossiness = true;

      const material = loadMtl._createMaterial(
        {
          diffuseTexture: diffuseTexture,
          alphaTexture: alphaTexture,
        },
        options,
      );

      const pbr = material.extensions.KHR_materials_pbrSpecularGlossiness;
      expect(pbr.diffuseTexture).toBeDefined();

      let hasBlack = false;
      let hasWhite = false;
      const pixels = pbr.diffuseTexture.pixels;
      const pixelsLength = pixels.length / 4;
      for (let i = 0; i < pixelsLength; ++i) {
        const alpha = pixels[i * 4 + 3];
        hasBlack = hasBlack || alpha === 0;
        hasWhite = hasWhite || alpha === 255;
      }
      expect(hasBlack).toBe(true);
      expect(hasWhite).toBe(true);
      expect(pbr.diffuseFactor[3]).toEqual(1);
      expect(material.alphaMode).toBe("BLEND");
      expect(material.doubleSided).toBe(true);
    });

    it("packs the red channel when diffuse and map_d use the same texture", () => {
      options.specularGlossiness = true;

      const material = loadMtl._createMaterial(
        {
          diffuseTexture: diffuseTexture,
          alphaTexture: diffuseTexture,
        },
        options,
      );

      const pbr = material.extensions.KHR_materials_pbrSpecularGlossiness;
      const pixels = pbr.diffuseTexture.pixels;
      for (let i = 0; i < pixels.length / 4; ++i) {
        expect(pixels[i * 4 + 3]).toBe(diffuseTexture.pixels[i * 4]);
      }
      expect(material.alphaMode).toBe("BLEND");
      expect(material.doubleSided).toBe(true);
    });

    it("uses doubleSidedMaterial option", () => {
      options.specularGlossiness = true;
      options.doubleSidedMaterial = true;

      const material = loadMtl._createMaterial(undefined, options);
      expect(material.doubleSided).toBe(true);
    });
  });
});
