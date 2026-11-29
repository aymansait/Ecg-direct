
const GRID_STEP = 9;

const MYOCARDIUM_REGIONS = [
  { id: "Right_atrium", type: "atrial" },
  { id: "Left_atrium", type: "atrial" },
  { id: "Atrial_septum", type: "atrial-septum" },
  { id: "Septum", type: "ventricular-septum" },
  { id: "Right_Ventricle", type: "ventricular" },
  { id: "Left_Ventricle", type: "ventricular" }
];

const SPECIALIZED_IDS = [
  "SAN",
  "AV_node",
  "Internodal_pathway_1",
  "Path_11",
  "Path_12",
  "Path_13",
  "Path_14",
  "Path_15"
];

function prepareShape(svg, shape) {
  try {
    const matrix = shape.getCTM();
    if (!matrix) return null;

    const inverse = matrix.inverse();
    const bounds = shape.getBBox();

    const isPath = shape.tagName.toLowerCase() === "path";
    const hasFill = shape.getAttribute("fill") !== "none";

    return {
      shape,
      inverse,
      bounds,
      testFill: !isPath || hasFill,
      testStroke: isPath
    };
  } catch {
    return null;
  }
}

function prepareElements(svg, elements) {
  const prepared = [];

  for (const element of elements) {
    if (!element) continue;

    const shapes = [];

    if (element.matches?.("path, ellipse, polygon")) {
      shapes.push(element);
    }

    shapes.push(
      ...element.querySelectorAll("path, ellipse, polygon")
    );

    for (const shape of shapes) {
      const preparedShape = prepareShape(svg, shape);
      if (preparedShape) prepared.push(preparedShape);
    }
  }

  return prepared;
}

function hitShape(svg, prepared, x, y) {
  const point = svg.createSVGPoint();
  point.x = x;
  point.y = y;

  for (const item of prepared) {
    const local = point.matrixTransform(item.inverse);
    const b = item.bounds;

    const padding = item.testStroke ? GRID_STEP : 0;

    if (
      local.x < b.x - padding ||
      local.x > b.x + b.width + padding ||
      local.y < b.y - padding ||
      local.y > b.y + b.height + padding
    ) {
      continue;
    }

    try {
      if (
        item.testFill &&
        item.shape.isPointInFill(local)
      ) {
        return true;
      }

      if (
        item.testStroke &&
        item.shape.isPointInStroke(local)
      ) {
        return true;
      }
    } catch {
      // Ignore unsupported SVG geometry.
    }
  }

  return false;
}

export function buildTissueGrid(svg, gridStep = GRID_STEP) {
  if (!svg) {
    throw new Error("An SVG element is required.");
  }

  const viewBox = svg.viewBox.baseVal;

  const regionMasks = MYOCARDIUM_REGIONS.map((region) => ({
    ...region,
    shapes: prepareElements(svg, [
      svg.getElementById(region.id)
    ])
  })).filter((region) => region.shapes.length > 0);

  const specializedElements = SPECIALIZED_IDS
    .map((id) => svg.getElementById(id))
    .filter(Boolean);

  svg.querySelectorAll('[id^="Pencil_Path"]').forEach((element) => {
    specializedElements.push(element);
  });

  const specializedMasks = prepareElements(
    svg,
    specializedElements
  );

  const columns = Math.ceil(viewBox.width / gridStep);
  const rows = Math.ceil(viewBox.height / gridStep);

  const cells = [];
  const cellMap = new Map();

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = viewBox.x + column * gridStep + gridStep / 2;
      const y = viewBox.y + row * gridStep + gridStep / 2;

      let tissue = {
        tissueType: "background",
        visible: false,
        conductive: false,
        conductionSpeed: 0
      };

      if (hitShape(svg, specializedMasks, x, y)) {
        tissue = {
          tissueType: "specialized",
          visible: false,
          conductive: true,
          conductionSpeed: 3
        };
      } else {
        for (const region of regionMasks) {
          if (hitShape(svg, region.shapes, x, y)) {
            let speed = 1;

            if (
              region.type === "ventricular" ||
              region.type === "ventricular-septum"
            ) {
              speed = 0.65;
            }

            tissue = {
              tissueType: region.type,
              visible: true,
              conductive: true,
              conductionSpeed: speed
            };

            break;
          }
        }
      }

      const cell = {
        id: `${row}-${column}`,
        row,
        column,
        x,
        y,
        ...tissue,
        activationTime: Infinity,
        neighbors: []
      };

      cells.push(cell);
      cellMap.set(cell.id, cell);
    }
  }

  const offsets = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];

  for (const cell of cells) {
    for (const [dr, dc] of offsets) {
      const neighbor = cellMap.get(
        `${cell.row + dr}-${cell.column + dc}`
      );

      if (neighbor) {
        cell.neighbors.push(neighbor.id);
      }
    }
  }

  return {
    cells,
    rows,
    columns,
    gridStep,
    cellMap
  };
}
