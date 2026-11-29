
import { useEffect, useRef, useState } from "react";
import {
  loadHeartGeometry,
  HEART_SVG_URL,
  HEART_WIDTH,
  HEART_HEIGHT,
} from "../engine/heartGeometry";

const SCALE = 2;
const BATCH_SIZE = 700;

// ECG 00033: selected five-beat segment.
const SAMPLE_RATE = 500;
const START_SAMPLE = 598;
const R_PEAKS = [790, 1186, 1586, 1978, 2375].map(
  sample => ((sample - START_SAMPLE) / SAMPLE_RATE) * 1000
);

// Relative to the R peak.
// These are provisional model timings, not intracardiac measurements.
const TIMING = {
  pOnset: -190,
  pEnd: -104,
  qrsOnset: -34,
};

// Each structure has its own activation window.
// Overlapping windows represent simultaneous conduction.
const PATHWAYS = [
  {
    id: "SAN",
    names: ["SAN"],
    start: -190,
    end: -180,
    mode: "radial",
    fadeStart: -155,
    fadeEnd: -135,
  },
  {
    id: "RA",
    names: ["right_atrium", "right_atrial_myocardium", "RA"],
    start: -186,
    end: -118,
    mode: "fromSAN",
    fadeStart: -112,
    fadeEnd: -85,
  },
  {
    id: "ANT",
    names: ["internodal_anterior_existing"],
    start: -180,
    end: -112,
    mode: "toAV",
    fadeStart: -108,
    fadeEnd: -82,
  },
  {
    id: "MID",
    names: ["internodal_middle"],
    start: -174,
    end: -108,
    mode: "toAV",
    fadeStart: -104,
    fadeEnd: -80,
  },
  {
    id: "POST",
    names: ["internodal_posterior"],
    start: -176,
    end: -112,
    mode: "toAV",
    fadeStart: -108,
    fadeEnd: -82,
  },
  {
    id: "BACH",
    names: ["bachmanns_bundle"],
    start: -174,
    end: -125,
    mode: "toLA",
    fadeStart: -118,
    fadeEnd: -92,
  },
  {
    id: "LA",
    names: ["left_atrium"],
    start: -151,
    end: -104,
    mode: "fromBachmann",
    fadeStart: -100,
    fadeEnd: -76,
  },
  {
    id: "SEPTUM",
    names: ["interatrial_septum"],
    start: -158,
    end: -105,
    mode: "toAV",
    fadeStart: -100,
    fadeEnd: -76,
  },
  {
    id: "AV",
    names: ["AV_node"],
    start: -145,
    end: -34,
    mode: "toAV",
    fadeStart: -30,
    fadeEnd: -12,
  },
];

const YELLOW = "rgba(255,248,185,1)";
const BRIGHT = "rgba(255,255,225,1)";

const clamp = (v, a = 0, b = 1) =>
  Math.max(a, Math.min(b, v));

const smooth = (v) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};

const normalise = value =>
  String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

function getPathway(region) {
  const name = normalise(region);

  return PATHWAYS.find(pathway =>
    pathway.names.some(candidate =>
      normalise(candidate) === name
    )
  ) || null;
}

function average(cells) {
  if (!cells.length) return { x: 0, y: 0 };

  return cells.reduce(
    (sum, cell) => ({
      x: sum.x + cell.x / cells.length,
      y: sum.y + cell.y / cells.length,
    }),
    { x: 0, y: 0 }
  );
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function projection(cell, origin, target) {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const lengthSquared = dx * dx + dy * dy;

  if (lengthSquared < 0.001) return 0.5;

  return clamp(
    ((cell.x - origin.x) * dx +
      (cell.y - origin.y) * dy) / lengthSquared
  );
}

function makeSpatialProgress(model) {
  const groups = new Map(
    PATHWAYS.map(pathway => [pathway.id, []])
  );

  for (const cell of model.cells) {
    const pathway = getPathway(cell.region);
    if (pathway) groups.get(pathway.id).push(cell);
  }

  const centres = {};

  for (const pathway of PATHWAYS) {
    centres[pathway.id] = average(groups.get(pathway.id));
  }

  const san = centres.SAN;
  const av = centres.AV;
  const la = centres.LA;
  const bach = centres.BACH;

  const progressByCell = new Map();

  for (const pathway of PATHWAYS) {
    const cells = groups.get(pathway.id);
    if (!cells.length) continue;

    let origin;
    let target;

    switch (pathway.mode) {
      case "radial":
        origin = san;
        target = {
          x: san.x + 1,
          y: san.y + 1,
        };
        break;

      case "fromSAN":
        origin = san;
        target = av;
        break;

      case "toAV":
        origin = centres[pathway.id];
        target = av;
        break;

      case "toLA":
        origin = san;
        target = la;
        break;

      case "fromBachmann":
        origin = bach;
        target = la;
        break;

      default:
        origin = san;
        target = av;
    }

    const minX = Math.min(...cells.map(c => c.x));
    const maxX = Math.max(...cells.map(c => c.x));
    const minY = Math.min(...cells.map(c => c.y));
    const maxY = Math.max(...cells.map(c => c.y));

    for (const cell of cells) {
      let p;

      if (pathway.mode === "radial") {
        const radius = Math.max(
          1,
          Math.hypot(maxX - minX, maxY - minY) / 2
        );

        p = clamp(distance(cell, san) / radius);
      } else if (pathway.mode === "toAV") {
        // The pathways are spatially recruited towards the AV node.
        p = projection(cell, origin, target);
      } else {
        p = projection(cell, origin, target);
      }

      progressByCell.set(cell.id, p);
    }
  }

  return { groups, progressByCell, centres };
}

function createMaskCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = HEART_WIDTH * SCALE;
  canvas.height = HEART_HEIGHT * SCALE;
  return canvas;
}

function yieldFrame() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

async function buildRegionMasks(model, onProgress, cancelled) {
  const { groups, progressByCell, centres } =
    makeSpatialProgress(model);

  const masks = new Map();
  const total = [...groups.values()].reduce(
    (sum, cells) => sum + cells.length,
    0
  );

  let completed = 0;

  for (const pathway of PATHWAYS) {
    const cells = groups.get(pathway.id);

    if (!cells.length) continue;

    const mask = createMaskCanvas();
    const ctx = mask.getContext("2d");

    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.8;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Cells are sorted spatially along their propagation direction.
    const ordered = [...cells].sort(
      (a, b) =>
        progressByCell.get(a.id) - progressByCell.get(b.id)
    );

    for (
      let offset = 0;
      offset < ordered.length;
      offset += BATCH_SIZE
    ) {
      if (cancelled()) {
        throw new Error("Activation mask generation cancelled.");
      }

      const batch = ordered.slice(
        offset,
        offset + BATCH_SIZE
      );

      ctx.beginPath();

      for (const cell of batch) {
        const vertices = cell.vertices;

        ctx.moveTo(vertices[0][0], vertices[0][1]);

        for (let i = 1; i < vertices.length; i++) {
          ctx.lineTo(vertices[i][0], vertices[i][1]);
        }

        ctx.closePath();
      }

      ctx.fill();
      ctx.stroke();

      completed += batch.length;
      onProgress(Math.round(completed / total * 100));

      await yieldFrame();
    }

    masks.set(pathway.id, {
      mask,
      cells: ordered,
      progressByCell,
    });
  }

  return { masks, groups, centres, progressByCell };
}

function getBeat(time) {
  let selected = null;

  for (const peak of R_PEAKS) {
    if (time >= peak + TIMING.pOnset) {
      selected = peak;
    }
  }

  return selected;
}


function drawPathway(ctx, surface, pathway, relativeTime) {
  const { start, end, fadeStart, fadeEnd } = pathway;

    if (relativeTime < start || relativeTime >= fadeEnd) return;

      const progress = clamp(
          (relativeTime - start) / Math.max(1, end - start)
            );

              const fadeIn = smooth(progress / 0.12);
                const fadeOut = 1 - smooth(
                    (relativeTime - fadeStart) /
                        Math.max(1, fadeEnd - fadeStart)
                          );

                            const alpha = fadeIn * fadeOut;

                              if (alpha < 0.005) return;

                                const mask = surface.mask;
                                  const bounds = surface.bounds;

                                    const x = bounds.minX * SCALE;
                                      const y = bounds.minY * SCALE;
                                        const width = Math.max(1, (bounds.maxX - bounds.minX) * SCALE);
                                          const height = Math.max(1, (bounds.maxY - bounds.minY) * SCALE);

                                            const layer = surface.layer;
                                              const layerCtx = layer.getContext("2d");

                                                layerCtx.clearRect(0, 0, layer.width, layer.height);

                                                  const front = progress;
                                                    const trail = 0.12;

                                                      let gradient;

                                                        if (pathway.id === "AV") {
                                                            // AV-node sequence: Stage 1 -> Stage 4.
                                                                // Direction: inferior/lower portion towards superior/upper portion,
                                                                    // with a slight rightward progression.

                                                                        const dx = 342.31 - 334.26;
                                                                            const dy = 343.99 - 363.94;

                                                                                const length = Math.hypot(dx, dy);
                                                                                    const ux = dx / length;
                                                                                        const uy = dy / length;

                                                                                            const cx = x + width / 2;
                                                                                                const cy = y + height / 2;

                                                                                                    const extent = (
                                                                                                          Math.abs(ux) * width +
                                                                                                                Math.abs(uy) * height
                                                                                                                    ) / 2;

                                                                                                                        gradient = layerCtx.createLinearGradient(
                                                                                                                              cx - ux * extent,
                                                                                                                                    cy - uy * extent,
                                                                                                                                          cx + ux * extent,
                                                                                                                                                cy + uy * extent
                                                                                                                                                    );
                                                                                                                                                      } else {
                                                                                                                                                          // Preserve the original gradient direction for every other structure.
                                                                                                                                                              gradient = layerCtx.createLinearGradient(
                                                                                                                                                                    x, y, x + width, y + height
                                                                                                                                                                        );
                                                                                                                                                                          }

                                                                                                                                                                            gradient.addColorStop(0, YELLOW);
                                                                                                                                                                              gradient.addColorStop(clamp(front - trail), YELLOW);
                                                                                                                                                                                gradient.addColorStop(front, BRIGHT);
                                                                                                                                                                                  gradient.addColorStop(
                                                                                                                                                                                      clamp(front + 0.035),
                                                                                                                                                                                          "rgba(255,255,225,0)"
                                                                                                                                                                                            );
                                                                                                                                                                                              gradient.addColorStop(1, "rgba(255,255,225,0)");

                                                                                                                                                                                                layerCtx.fillStyle = gradient;
                                                                                                                                                                                                  layerCtx.fillRect(0, 0, layer.width, layer.height);

                                                                                                                                                                                                    layerCtx.globalCompositeOperation = "destination-in";
                                                                                                                                                                                                      layerCtx.drawImage(mask, 0, 0);
                                                                                                                                                                                                        layerCtx.globalCompositeOperation = "source-over";

                                                                                                                                                                                                          ctx.save();
                                                                                                                                                                                                            ctx.globalAlpha = alpha;
                                                                                                                                                                                                              ctx.drawImage(layer, 0, 0);
                                                                                                                                                                                                                ctx.restore();
                                                                                                                                                                                                                }
                                                                                                                                                                                                                

function drawFrame(overlay, surfaces, time) {
  const ctx = overlay.getContext("2d");
  ctx.clearRect(0, 0, overlay.width, overlay.height);

  const peak = getBeat(time);
  if (peak === null) return;

  const relativeTime = time - peak;

  for (const pathway of PATHWAYS) {
    const surface = surfaces.get(pathway.id);
    if (!surface) continue;

    drawPathway(ctx, surface, pathway, relativeTime);
  }
}

export default function ProfileHeartWebGL({ time = 0 }) {
  const hostRef = useRef(null);
  const stageRef = useRef(null);
  const backgroundRef = useRef(null);
  const overlayRef = useRef(null);
  const rendererRef = useRef(null);
  const timeRef = useRef(time);

  const [status, setStatus] = useState("Loading heart anatomy…");
  const [progress, setProgress] = useState(0);
  const [cellCount, setCellCount] = useState(0);

  useEffect(() => {
    timeRef.current = time;

    if (rendererRef.current) {
      drawFrame(
        rendererRef.current.overlay,
        rendererRef.current.surfaces,
        time
      );
    }
  }, [time]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = null;

    async function initialise() {
      try {
        const [model, response] = await Promise.all([
          loadHeartGeometry(HEART_SVG_URL),
          fetch(HEART_SVG_URL),
        ]);

        if (!response.ok) {
          throw new Error("Could not load the heart SVG.");
        }

        if (cancelled) return;

        setStatus("Building progressive activation model…");

        const built = await buildRegionMasks(
          model,
          setProgress,
          () => cancelled
        );

        if (cancelled) return;

        const svgText = await response.text();
        const parsed = new DOMParser().parseFromString(
          svgText,
          "image/svg+xml"
        );

        const svg = parsed.documentElement.cloneNode(true);

        svg.querySelectorAll(
          '[data-editable-layer="true"]'
        ).forEach(node => node.remove());

        objectUrl = URL.createObjectURL(
          new Blob(
            [new XMLSerializer().serializeToString(svg)],
            { type: "image/svg+xml" }
          )
        );

        const image = new Image();

        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () =>
            reject(new Error("Heart artwork could not be rendered."));
          image.src = objectUrl;
        });

        if (cancelled) return;

        const background = backgroundRef.current;
        const overlay = overlayRef.current;

        background.width = overlay.width = HEART_WIDTH * SCALE;
        background.height = overlay.height = HEART_HEIGHT * SCALE;

        const bgCtx = background.getContext("2d");
        bgCtx.clearRect(0, 0, background.width, background.height);
        bgCtx.drawImage(image, 0, 0, background.width, background.height);

        const surfaces = new Map();

        for (const pathway of PATHWAYS) {
          const entry = built.masks.get(pathway.id);
          if (!entry) continue;

          const cells = built.groups.get(pathway.id);

          const bounds = cells.reduce(
            (b, cell) => ({
              minX: Math.min(b.minX, cell.minX),
              minY: Math.min(b.minY, cell.minY),
              maxX: Math.max(b.maxX, cell.maxX),
              maxY: Math.max(b.maxY, cell.maxY),
            }),
            {
              minX: Infinity,
              minY: Infinity,
              maxX: -Infinity,
              maxY: -Infinity,
            }
          );

          surfaces.set(pathway.id, {
            mask: entry.mask,
            layer: createMaskCanvas(),
            bounds,
          });
        }

        rendererRef.current = {
          overlay,
          surfaces,
        };

        const total = [...built.groups.values()].reduce(
          (sum, cells) => sum + cells.length,
          0
        );

        setCellCount(total);
        setStatus("");

        drawFrame(overlay, surfaces, timeRef.current);

      } catch (error) {
        if (!cancelled) {
          console.error(error);
          setStatus(error.message || "Could not initialise the heart.");
        }
      }
    }

    initialise();

    return () => {
      cancelled = true;
      rendererRef.current = null;

      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    const stage = stageRef.current;

    if (!host || !stage) return;

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;

      if (!width || !height) return;

      const aspect = HEART_WIDTH / HEART_HEIGHT;
      let w = width;
      let h = w / aspect;

      if (h > height) {
        h = height;
        w = h * aspect;
      }

      stage.style.width = `${w}px`;
      stage.style.height = `${h}px`;
    };

    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={hostRef}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 300,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <div
        ref={stageRef}
        style={{
          position: "relative",
          flex: "0 0 auto",
        }}
      >
        <canvas
          ref={backgroundRef}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
          }}
        />

        <canvas
          ref={overlayRef}
          aria-label="Progressive atrial conduction from the SA node to the AV node"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
          }}
        />
      </div>

      {status && (
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            right: 12,
            zIndex: 5,
            padding: 10,
            borderRadius: 8,
            background: "#101827",
            color: "#f8fafc",
            fontSize: 12,
          }}
        >
          {status}

          {status.includes("Building") && (
            <div
              style={{
                height: 5,
                marginTop: 7,
                background: "#334155",
                borderRadius: 5,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${progress}%`,
                  height: "100%",
                  background: "#f5df78",
                }}
              />
            </div>
          )}
        </div>
      )}

      <div
        style={{
          position: "absolute",
          bottom: 8,
          right: 10,
          color: "#aab6c8",
          fontSize: 11,
        }}
      >
        {cellCount.toLocaleString()} mapped atrial conduction cells
      </div>
    </div>
  );
}
