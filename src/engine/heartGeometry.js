
/**
 * Heart Geometry Engine
 *
 * Loads the anatomical SVG from GitHub,
 * extracts individual hexagonal cells from
 * SVG path subpaths, and creates a geometry
 * registry for the Canvas renderer.
 *
 * Source:
 * cardiac-model-assets/heart (1).svg
 */

 export const HEART_SVG_URL =
 "https://raw.githubusercontent.com/aymansait/cardiac-model-assets/main/heart%20%281%29.svg";

export const HEART_WIDTH = 752;
export const HEART_HEIGHT = 760;

const SVG_NS = "http://www.w3.org/2000/svg";

const COMMANDS = /[a-zA-Z]|[-+]?(?:\d*\.)?\d+(?:[eE][-+]?\d+)?/g;

function extractSubpaths(pathData) {
 const tokens = pathData.match(COMMANDS) || [];
 const polygons = [];

 let index = 0;
 let command = null;
 let x = 0;
 let y = 0;
 let startX = 0;
 let startY = 0;
 let vertices = [];

 function isCommand(token) {
   return /^[a-zA-Z]$/.test(token);
 }

 function readNumber() {
   return Number(tokens[index++]);
 }

 function finishPolygon() {
   if (vertices.length >= 3) {
     polygons.push(vertices);
   }
   vertices = [];
 }

 while (index < tokens.length) {
   if (isCommand(tokens[index])) {
     command = tokens[index++];
   }

   if (!command) break;

   const relative = command === command.toLowerCase();
   const type = command.toUpperCase();

   if (type === "Z") {
     x = startX;
     y = startY;
     finishPolygon();
     command = null;
     continue;
   }

   if (type === "M") {
     finishPolygon();

     const nx = readNumber();
     const ny = readNumber();

     x = relative ? x + nx : nx;
     y = relative ? y + ny : ny;

     startX = x;
     startY = y;
     vertices.push([x, y]);

     command = relative ? "l" : "L";
     continue;
   }

   if (type === "L") {
     const nx = readNumber();
     const ny = readNumber();

     x = relative ? x + nx : nx;
     y = relative ? y + ny : ny;

     vertices.push([x, y]);
     continue;
   }

   if (type === "H") {
     const nx = readNumber();
     x = relative ? x + nx : nx;
     vertices.push([x, y]);
     continue;
   }

   if (type === "V") {
     const ny = readNumber();
     y = relative ? y + ny : ny;
     vertices.push([x, y]);
     continue;
   }

   throw new Error(
     `Unsupported SVG path command: ${command}`
   );
 }

 finishPolygon();
 return polygons;
}

function calculateGeometry(vertices) {
 let minX = Infinity;
 let minY = Infinity;
 let maxX = -Infinity;
 let maxY = -Infinity;

 let sumX = 0;
 let sumY = 0;

 for (const [x, y] of vertices) {
   minX = Math.min(minX, x);
   minY = Math.min(minY, y);
   maxX = Math.max(maxX, x);
   maxY = Math.max(maxY, y);

   sumX += x;
   sumY += y;
 }

 return {
   x: sumX / vertices.length,
   y: sumY / vertices.length,
   minX,
   minY,
   maxX,
   maxY,
   width: maxX - minX,
   height: maxY - minY,
 };
}

function parseHeartSVG(svgText, onProgress) {
 const parser = new DOMParser();

 const document = parser.parseFromString(
   svgText,
   "image/svg+xml"
 );

 const parseError = document.querySelector("parsererror");

 if (parseError) {
   throw new Error("The heart SVG could not be parsed.");
 }

 const svg = document.documentElement;

 const editableGroups = Array.from(
   svg.querySelectorAll(
     'g[data-editable-layer="true"]'
   )
 );

 if (!editableGroups.length) {
   throw new Error(
     "No editable anatomical layers were found."
   );
 }

 const regions = [];
 const cells = [];

 let totalCells = 0;

 editableGroups.forEach((group, groupIndex) => {
   let region =
     group.getAttribute("data-region") ||
     group.getAttribute("data-source-id") ||
     `region_${groupIndex}`;

   if (
     group.getAttribute("data-method")?.includes(
       "Purkinje"
     )
   ) {
     region = "Purkinje_network";
   }

   const regionCells = [];
   const paths = group.querySelectorAll("path");

   paths.forEach((path) => {
     const pathData = path.getAttribute("d");
     if (!pathData) return;

     const polygons = extractSubpaths(pathData);

     polygons.forEach((vertices) => {
       const geometry = calculateGeometry(vertices);

       const cell = {
         id: `${region}_${regionCells.length}`,
         region,
         x: geometry.x,
         y: geometry.y,
         minX: geometry.minX,
         minY: geometry.minY,
         maxX: geometry.maxX,
         maxY: geometry.maxY,
         width: geometry.width,
         height: geometry.height,
         vertices,
         selected: false,
         stageId: null,
       };

       regionCells.push(cell);
       cells.push(cell);
     });
   });

   regions.push({
     id: region,
     label: region.replaceAll("_", " "),
     cellCount: regionCells.length,
     cells: regionCells,
   });

   totalCells += regionCells.length;

   onProgress?.({
     region,
     completedRegions: groupIndex + 1,
     totalRegions: editableGroups.length,
     completedCells: totalCells,
   });
 });

 return {
   width: HEART_WIDTH,
   height: HEART_HEIGHT,
   regions,
   cells,
   totalCells: cells.length,
   totalRegions: regions.length,
 };
}

export async function loadHeartGeometry(
 url = HEART_SVG_URL,
 onProgress
) {
 const response = await fetch(url);

 if (!response.ok) {
   throw new Error(
     `Heart SVG loading failed: ${response.status}`
   );
 }

 const svgText = await response.text();

 return parseHeartSVG(svgText, onProgress);
}
