"use strict";

const triangulatePolygonModule = require("./triangulatePolygon");

module.exports = triangulatePolygonModule.PolygonTriangulator;
module.exports.PolygonTriangulator =
  triangulatePolygonModule.PolygonTriangulator;
module.exports.triangulatePolygon = triangulatePolygonModule;
module.exports.PolygonTriangulationError =
  triangulatePolygonModule.PolygonTriangulationError;
