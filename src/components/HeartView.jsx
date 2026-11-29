
import { useEffect, useRef, useState } from "react";
import "./HeartView.css";

const ACTIVATION_STAGES = [
  { id: "SA_cells", start: 0, end: 5, direction: "radial", origin: "top-left" },
  { id: "IN1_cells", start: 5, end: 35, direction: "vertical", origin: "top" },
  { id: "IN2_cells", start: 5, end: 35, direction: "vertical", origin: "top" },
  { id: "IN3_cells", start: 5, end: 40, direction: "vertical", origin: "top" },
  { id: "BB_cells", start: 15, end: 45, direction: "horizontal", origin: "left" },
  { id: "RA_cells", start: 5, end: 80, direction: "radial", origin: "top-left" },
  { id: "AS_cells", start: 30, end: 85, direction: "vertical", origin: "top" },
  { id: "LA_cells", start: 40, end: 120, direction: "radial", origin: "top-left" },
  { id: "AVN_cells", start: 45, end: 200, direction: "vertical", origin: "top" },
  { id: "HIS_cells", start: 200, end: 210, direction: "vertical", origin: "top" },
  { id: "LBB_cells", start: 212, end: 230, direction: "vertical", origin: "top" },
  { id: "RBB_cells", start: 225, end: 243, direction: "vertical", origin: "top" },
  {
    id: "L_Purkinje_cells",
    selector: '#L_Purkinje_cells path[id^="PUR_L_cell_"]',
    start: 230,
    end: 265,
    direction: "vertical",
    origin: "bottom",
  },
  {
    id: "R_Purkinje_cells",
    selector: '#R_Purkinje_cells path[id^="PUR_R_cell_"]',
    start: 243,
    end: 278,
    direction: "vertical",
    origin: "bottom",
  },
];

const SEPTAL_STAGE = {
  start: 215,
  end: 255,
  downwardWeight: 0.78,
  acrossWeight: 0.22,
  curtainWidth: 18,
};

const VENTRICULAR_STAGE = {
  delayAfterPurkinje: 3,
  lvTransmuralSpread: 24,
  lvApexToBaseStagger: 8,
  rvTransmuralSpread: 28,
  rvApexToBaseStagger: 7,
  fadeDuration: 10,
  sliceHeight: 14,
};

// Repolarization timing
const ATRIAL_PLATEAU = 60;
const ATRIAL_REPOLARIZATION = 40;

const VENTRICULAR_PLATEAU = 150;
const VENTRICULAR_REPOLARIZATION = 80;

const CONDUCTION_PLATEAU = 40;
const CONDUCTION_REPOLARIZATION = 60;

async function loadSvgTextWithRetry(maxAttempts = 3) {
  let lastError;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await fetch(
        `/heart.svg?cacheBust=${Date.now()}-${attempt}`,
        { cache: "no-store" }
      );

      if (!response.ok) {
        throw new Error(`SVG request failed: ${response.status}`);
      }

      const svgText = await response.text();
      const parsed = new DOMParser().parseFromString(
        svgText,
        "image/svg+xml"
      );

      if (
        parsed.querySelector("parsererror") ||
        parsed.documentElement?.tagName.toLowerCase() !== "svg"
      ) {
        throw new Error("Invalid or incomplete SVG response.");
      }

      return svgText;
    } catch (error) {
      lastError = error;

      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) =>
          setTimeout(resolve, 300 * (attempt + 1))
        );
      }
    }
  }

  throw lastError;
}

function safeGetBBox(el) {
  try {
    const box = el.getBBox();
    if (!box || (!box.width && !box.height)) return null;
    return box;
  } catch {
    return null;
  }
}

function getCellCenters(elements) {
  return elements
    .map((el) => {
      const box = safeGetBBox(el);
      if (!box) return null;

      return {
        el,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
      };
    })
    .filter(Boolean);
}

function calculateCellPositions(elements, stage) {
  const cells = getCellCenters(elements);
  if (!cells.length) return [];

  const minX = Math.min(...cells.map((c) => c.x));
  const maxX = Math.max(...cells.map((c) => c.x));
  const minY = Math.min(...cells.map((c) => c.y));
  const maxY = Math.max(...cells.map((c) => c.y));

  const originX =
    stage.origin === "left"
      ? minX
      : stage.origin === "right"
      ? maxX
      : (minX + maxX) / 2;

  const originY =
    stage.origin === "top"
      ? minY
      : stage.origin === "bottom"
      ? maxY
      : (minY + maxY) / 2;

  const distances = cells.map((cell) => {
    if (stage.direction === "vertical") {
      return stage.origin === "bottom"
        ? maxY - cell.y
        : cell.y - minY;
    }

    if (stage.direction === "horizontal") {
      return stage.origin === "right"
        ? maxX - cell.x
        : cell.x - minX;
    }

    return Math.hypot(
      cell.x - originX,
      cell.y - originY
    );
  });

  const maxDistance = Math.max(...distances, 1);

  return cells.map((cell, index) => ({
    el: cell.el,
    x: cell.x,
    y: cell.y,
    progress: distances[index] / maxDistance,
  }));
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function calculateSeptalGeometry(cells) {
  const centerX =
    cells.reduce((sum, c) => sum + c.x, 0) / cells.length;
  const centerY =
    cells.reduce((sum, c) => sum + c.y, 0) / cells.length;

  let xx = 0;
  let yy = 0;
  let xy = 0;

  cells.forEach((cell) => {
    const dx = cell.x - centerX;
    const dy = cell.y - centerY;

    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  });

  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);

  let longX = Math.cos(angle);
  let longY = Math.sin(angle);

  if (longY < 0) {
    longX *= -1;
    longY *= -1;
  }

  let crossX = -longY;
  let crossY = longX;

  if (crossX < 0) {
    crossX *= -1;
    crossY *= -1;
  }

  const projected = cells.map((cell) => {
    const dx = cell.x - centerX;
    const dy = cell.y - centerY;

    return {
      ...cell,
      longitudinal: dx * longX + dy * longY,
      transverse: dx * crossX + dy * crossY,
    };
  });

  const longValues = projected.map((c) => c.longitudinal);
  const transValues = projected.map((c) => c.transverse);

  return {
    cells: projected,
    minLong: Math.min(...longValues),
    maxLong: Math.max(...longValues),
    minTrans: Math.min(...transValues),
    maxTrans: Math.max(...transValues),
  };
}

function calculateLocalSeptalMidpoints(cells) {
  return cells.map((cell) => {
    const nearby = cells
      .filter(
        (other) =>
          Math.abs(other.longitudinal - cell.longitudinal) <= 18
      )
      .map((other) => other.transverse);

    return {
      ...cell,
      localMidpoint: nearby.length ? median(nearby) : cell.transverse,
    };
  });
}

function getSeptalParallelBandColor(cell, geometry) {
  const isRightSide = cell.transverse >= cell.localMidpoint;

  const span = Math.max(
    isRightSide
      ? geometry.maxTrans - cell.localMidpoint
      : cell.localMidpoint - geometry.minTrans,
    1
  );

  const sideStrength = Math.max(
    0,
    Math.min(1, Math.abs(cell.transverse - cell.localMidpoint) / span)
  );

  const leftEdge = [255, 130, 120];
  const leftCore = [235, 65, 65];

  const rightCore = [60, 215, 165];
  const rightEdge = [150, 245, 215];

  const start = isRightSide ? rightEdge : leftEdge;
  const end = isRightSide ? rightCore : leftCore;

  const color = start.map((value, index) =>
    Math.round(value + (end[index] - value) * sideStrength)
  );

  return `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
}

function buildVentricularWallCells(svg, purkinjeTimedCells) {
  const results = [];

  // Right ventricular wall
  const rvGroup = svg.querySelector("#RV_cells");

  if (rvGroup) {
    const rvCells = getCellCenters(
      Array.from(rvGroup.querySelectorAll("path[id]"))
    );

    if (rvCells.length) {
      const minY = Math.min(...rvCells.map((c) => c.y));
      const maxY = Math.max(...rvCells.map((c) => c.y));
      const ySpan = Math.max(maxY - minY, 1);

      const cx = rvCells.reduce((s, c) => s + c.x, 0) / rvCells.length;
      const cy = rvCells.reduce((s, c) => s + c.y, 0) / rvCells.length;

      let xx = 0, yy = 0, xy = 0;

      rvCells.forEach((c) => {
        const dx = c.x - cx;
        const dy = c.y - cy;
        xx += dx * dx;
        yy += dy * dy;
        xy += dx * dy;
      });

      const theta = 0.5 * Math.atan2(2 * xy, xx - yy);

      let nx = -Math.sin(theta);
      let ny = Math.cos(theta);

      const rPurkinje = purkinjeTimedCells.filter((p) => p.x <= cx + 40);
      const refPurkinje = rPurkinje.length
        ? rPurkinje
        : purkinjeTimedCells;

      const sampleEndoX = refPurkinje.length
        ? refPurkinje.reduce((s, p) => s + p.x, 0) / refPurkinje.length
        : cx + 15;

      const sampleEndoY = refPurkinje.length
        ? refPurkinje.reduce((s, p) => s + p.y, 0) / refPurkinje.length
        : cy;

      const dotEndo =
        (sampleEndoX - cx) * nx + (sampleEndoY - cy) * ny;

      if (dotEndo > 0) {
        nx *= -1;
        ny *= -1;
      }

      const depthValues = rvCells.map(
        (c) => (c.x - cx) * nx + (c.y - cy) * ny
      );

      const minDepth = Math.min(...depthValues);
      const maxDepth = Math.max(...depthValues);
      const depthSpan = Math.max(maxDepth - minDepth, 1);

      rvCells.forEach((cell, idx) => {
        const endoToEpiProgress = Math.max(
          0,
          Math.min(1, (depthValues[idx] - minDepth) / depthSpan)
        );

        const apexToBaseProgress = Math.max(
          0,
          Math.min(1, (maxY - cell.y) / ySpan)
        );

        let nearestPurkinje = refPurkinje[0] || {
          x: cell.x,
          y: maxY,
          start: 245,
        };

        let bestDist = Infinity;

        for (let i = 0; i < refPurkinje.length; i++) {
          const p = refPurkinje[i];
          const d = Math.hypot(cell.x - p.x, cell.y - p.y);

          if (d < bestDist) {
            bestDist = d;
            nearestPurkinje = p;
          }
        }

        const start =
          nearestPurkinje.start +
          VENTRICULAR_STAGE.delayAfterPurkinje +
          endoToEpiProgress * VENTRICULAR_STAGE.rvTransmuralSpread +
          apexToBaseProgress * VENTRICULAR_STAGE.rvApexToBaseStagger;

        cell.el.setAttribute("opacity", "0");

        results.push({
          el: cell.el,
          start,
          fadeDuration: VENTRICULAR_STAGE.fadeDuration,
          isAtrial: false,
          isVentricular: true,
        });
      });
    }
  }

  // Left ventricular wall
  const lvGroup = svg.querySelector("#LV_cells");

  if (lvGroup) {
    const lvCells = getCellCenters(
      Array.from(lvGroup.querySelectorAll("path[id]"))
    );

    if (lvCells.length) {
      const minY = Math.min(...lvCells.map((c) => c.y));
      const maxY = Math.max(...lvCells.map((c) => c.y));
      const ySpan = Math.max(maxY - minY, 1);

      const slices = new Map();

      lvCells.forEach((cell) => {
        const key = Math.round(cell.y / VENTRICULAR_STAGE.sliceHeight);
        if (!slices.has(key)) slices.set(key, []);
        slices.get(key).push(cell);
      });

      lvCells.forEach((cell) => {
        const key = Math.round(cell.y / VENTRICULAR_STAGE.sliceHeight);
        const localSlice = slices.get(key) || lvCells;

        const minX = Math.min(...localSlice.map((c) => c.x));
        const maxX = Math.max(...localSlice.map((c) => c.x));
        const thickness = Math.max(maxX - minX, 1);

        const endoToEpiProgress = Math.max(
          0,
          Math.min(1, (cell.x - minX) / thickness)
        );

        const apexToBaseProgress = Math.max(
          0,
          Math.min(1, (maxY - cell.y) / ySpan)
        );

        let nearestPurkinje = purkinjeTimedCells[0] || {
          x: cell.x,
          y: maxY,
          start: 245,
        };

        let bestDist = Infinity;

        for (let i = 0; i < purkinjeTimedCells.length; i++) {
          const p = purkinjeTimedCells[i];
          const d = Math.hypot(cell.x - p.x, cell.y - p.y);

          if (d < bestDist) {
            bestDist = d;
            nearestPurkinje = p;
          }
        }

        const start =
          nearestPurkinje.start +
          VENTRICULAR_STAGE.delayAfterPurkinje +
          endoToEpiProgress * VENTRICULAR_STAGE.lvTransmuralSpread +
          apexToBaseProgress * VENTRICULAR_STAGE.lvApexToBaseStagger;

        cell.el.setAttribute("opacity", "0");

        results.push({
          el: cell.el,
          start,
          fadeDuration: VENTRICULAR_STAGE.fadeDuration,
          isAtrial: false,
          isVentricular: true,
        });
      });
    }
  }

  return results;
}

export default function HeartView({
  time = 0,
  cycleDuration = 800,
  showSeptalPreview = false,
}) {
  const containerRef = useRef(null);
  const cellsRef = useRef([]);

  const [svgReady, setSvgReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadHeart() {
      try {
        setLoading(true);
        setError("");
        setSvgReady(false);

        const svgText = await loadSvgTextWithRetry();

        const parsed = new DOMParser().parseFromString(
          svgText,
          "image/svg+xml"
        );

        const svg = document.importNode(parsed.documentElement, true);

        if (cancelled) return;

        svg.classList.add("heart-svg");
        svg.removeAttribute("width");
        svg.removeAttribute("height");
        svg.style.width = "100%";
        svg.style.height = "auto";
        svg.style.display = "block";

        if (!containerRef.current) {
          throw new Error("SVG container is not mounted.");
        }

        containerRef.current.replaceChildren(svg);

        svg
          .querySelector("#myocardium_activation_cells")
          ?.removeAttribute("display");

        svg
          .querySelector("#purkinje_activation_cells")
          ?.removeAttribute("display");

        const animatedCells = [];
        const purkinjeTimedCells = [];

        ACTIVATION_STAGES.forEach((stage) => {
          const elements = stage.selector
            ? Array.from(svg.querySelectorAll(stage.selector))
            : Array.from(
                svg.querySelectorAll(`#${stage.id} path[id]`)
              );

          const positionedCells = calculateCellPositions(
            elements,
            stage
          );

          if (!positionedCells.length) return;

          const isAtrial = [
            "SA_cells",
            "IN1_cells",
            "IN2_cells",
            "IN3_cells",
            "BB_cells",
            "RA_cells",
            "AS_cells",
            "LA_cells",
          ].includes(stage.id);

          const isConduction = [
            "AVN_cells",
            "HIS_cells",
            "LBB_cells",
            "RBB_cells",
            "L_Purkinje_cells",
            "R_Purkinje_cells",
          ].includes(stage.id);

          const isPurkinje =
            stage.id === "L_Purkinje_cells" ||
            stage.id === "R_Purkinje_cells";

          positionedCells.forEach(({ el, x, y, progress }) => {
            el.setAttribute("opacity", "0");

            const start =
              stage.start + progress * (stage.end - stage.start);

            animatedCells.push({
              el,
              start,
              fadeDuration: 1,
              isAtrial,
              isConduction,
              isVentricular: false,
            });

            if (isPurkinje) {
              purkinjeTimedCells.push({ x, y, start });
            }
          });
        });

        const septumGroup = svg.querySelector("#IVS_cells");

        if (septumGroup) {
          const septalElements = Array.from(
            septumGroup.querySelectorAll(
              'path[id^="IVS_cell_"]'
            )
          );

          const septalCells = getCellCenters(septalElements);

          if (septalCells.length) {
            const geometry = calculateSeptalGeometry(septalCells);

            const locallyDividedCells =
              calculateLocalSeptalMidpoints(geometry.cells);

            const longSpan = Math.max(
              geometry.maxLong - geometry.minLong,
              1
            );

            const transSpan = Math.max(
              geometry.maxTrans - geometry.minTrans,
              1
            );

            locallyDividedCells.forEach((cell) => {
              if (showSeptalPreview) {
                cell.el.setAttribute(
                  "fill",
                  getSeptalParallelBandColor(cell, geometry)
                );
              }

              cell.el.setAttribute("opacity", "0");

              const downwardProgress = Math.max(
                0,
                Math.min(
                  1,
                  (cell.longitudinal - geometry.minLong) / longSpan
                )
              );

              const rawTransRatio = Math.max(
                0,
                Math.min(
                  1,
                  (cell.transverse - geometry.minTrans) / transSpan
                )
              );

              const leftToRightProgress = 1 - rawTransRatio;

              const diagonalCurtainProgress =
                SEPTAL_STAGE.downwardWeight * downwardProgress +
                SEPTAL_STAGE.acrossWeight * leftToRightProgress;

              animatedCells.push({
                el: cell.el,
                start:
                  SEPTAL_STAGE.start +
                  diagonalCurtainProgress *
                    (SEPTAL_STAGE.end - SEPTAL_STAGE.start),
                fadeDuration: SEPTAL_STAGE.curtainWidth,
                isAtrial: false,
                isConduction: false,
                isVentricular: true,
              });
            });
          }
        }

        const ventricularCells = buildVentricularWallCells(
          svg,
          purkinjeTimedCells
        );

        animatedCells.push(...ventricularCells);

        if (!animatedCells.length) {
          throw new Error("No activation cells found.");
        }

        cellsRef.current = animatedCells;

        if (!cancelled) {
          setSvgReady(true);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          console.error(err);
          setError(err.message || "Unable to load heart.");
          setLoading(false);
        }
      }
    }

    loadHeart();

    return () => {
      cancelled = true;
    };
  }, [showSeptalPreview]);

  useEffect(() => {
    if (!svgReady) return;

    const effectiveTime =
      cycleDuration > 0
        ? ((time % cycleDuration) + cycleDuration) % cycleDuration
        : time;

    cellsRef.current.forEach(
      ({
        el,
        start,
        fadeDuration = 1,
        isAtrial,
        isConduction,
        isVentricular,
      }) => {
        const elapsed = effectiveTime - start;
        let opacity = 0;

        if (elapsed >= 0) {
          const ramp = Math.min(
            1,
            elapsed / Math.max(fadeDuration, 1)
          );

          const smoothRamp = ramp * ramp * (3 - 2 * ramp);

          let plateauDuration;
          let repolarizationDuration;

          if (isAtrial) {
            plateauDuration = ATRIAL_PLATEAU;
            repolarizationDuration = ATRIAL_REPOLARIZATION;
          } else if (isVentricular) {
            plateauDuration = VENTRICULAR_PLATEAU;
            repolarizationDuration = VENTRICULAR_REPOLARIZATION;
          } else if (isConduction) {
            plateauDuration = CONDUCTION_PLATEAU;
            repolarizationDuration = CONDUCTION_REPOLARIZATION;
          } else {
            plateauDuration = VENTRICULAR_PLATEAU;
            repolarizationDuration = VENTRICULAR_REPOLARIZATION;
          }

          if (elapsed < plateauDuration) {
            opacity = 0.95 * smoothRamp;
          } else if (
            elapsed < plateauDuration + repolarizationDuration
          ) {
            const progress =
              (elapsed - plateauDuration) / repolarizationDuration;

            const smooth = progress * progress * (3 - 2 * progress);

            opacity = 0.95 * (1 - smooth);
          }
        }

        el.setAttribute("opacity", opacity.toFixed(3));
      }
    );
  }, [time, cycleDuration, svgReady]);

  return (
    <div className="heart-panel">
      {loading && (
        <div className="heart-loading">
          Loading heart model...
        </div>
      )}

      {error && (
        <div className="heart-error">
          {error}
        </div>
      )}

      <div
        ref={containerRef}
        className="heart-svg-container"
      />

      {!loading && !error && (
        <div className="heart-legend">
          <span>
            <span className="legend-dot" />
            Electrical activation
          </span>
        </div>
      )}
    </div>
  );
}
