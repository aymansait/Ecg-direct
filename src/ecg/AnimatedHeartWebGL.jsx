import { useEffect, useRef, useState } from "react";
import {
  loadHeartGeometry,
  HEART_SVG_URL,
  HEART_WIDTH,
  HEART_HEIGHT,
} from "../engine/heartGeometry";

/*
 * GPU renderer for the existing cardiac SVG.
 *
 * Important:
 * - Uses the same GitHub SVG URL and geometry parser as the original app.
 * - Uses loadHeartGeometry(), which extracts the actual path sub-polygons.
 * - Does not expect a /heart.svg file in the public folder.
 * - Preserves the source SVG's 752 x 760 coordinate system and aspect ratio.
 */

const R_PEAKS = [790, 1186, 1586, 1978, 2375].map(
  (sample) => ((sample - 598) / 500) * 1000
);

const VERTEX_SHADER = `
attribute vec2 a_position;
attribute float a_stage;
attribute float a_progress;
uniform vec2 u_resolution;
varying float v_stage;
varying float v_progress;
void main() {
  vec2 zeroToOne = a_position / u_resolution;
  vec2 clip = zeroToOne * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_stage = a_stage;
  v_progress = a_progress;
}
`;

const FRAGMENT_SHADER = `
precision highp float;
varying float v_stage;
varying float v_progress;
uniform float u_time;
uniform float u_stageDuration;
uniform float u_waveDuration;
uniform float u_holdDuration;
void main() {
  float onset = v_stage * u_stageDuration + v_progress * u_waveDuration;
  float age = u_time - onset;
  if (age < 0.0 || age > u_holdDuration) discard;
  float fade = 1.0 - smoothstep(u_holdDuration * 0.72, u_holdDuration, age);
  vec3 colour = vec3(1.0, 0.88, 0.38);
  gl_FragColor = vec4(colour, 1.0 * fade);
}
`;

function normaliseName(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function classifyRegion(region) {
  const n = normaliseName(region);

  if (/sinoatrial|sanode|sinusnode|san/.test(n)) return 0;

  if (
    /bachmann|interatrial|internodal|rightatri|leftatri|atrium|atria|ra|la/.test(n)
  ) {
    return 1;
  }

  if (/avnode|atrioventricularnode/.test(n)) return 2;
  if (/bundleofhis|hisbundle|his/.test(n)) return 3;
  if (/leftbundle|rightbundle|bundlebranch/.test(n)) return 4;
  if (/purkinje/.test(n)) return 5;
  if (/septum|interventricular/.test(n)) return 6;

  if (
    /ventric|myocardium|freewall|epicard|endocard/.test(n)
  ) {
    return 7;
  }

  return -1;
}

function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

/*
 * This is a direct GPU-data equivalent of makeCellTimings() in
 * AnimationBuilder.jsx. The same per-region bounds and progress equations
 * are used so the activation wave travels in the same anatomical direction.
 */
function getProgress(type, x, y, bounds) {
  const w = Math.max(1, bounds.maxX - bounds.minX);
  const h = Math.max(1, bounds.maxY - bounds.minY);
  const nx = (x - bounds.minX) / w;
  const ny = (y - bounds.minY) / h;
  const cx = (bounds.minX + bounds.maxX) / 2;

  if (type === 0) {
    return 0;
  }

  if (type === 1) {
    const horizontal = x >= cx ? nx : 1 - nx;
    return clamp(0.68 * (1 - ny) + 0.32 * horizontal);
  }

  if (type === 2 || type === 3) {
    return clamp(0.5 * nx + 0.5 * (1 - ny));
  }

  if (type === 4 || type === 5) {
    return clamp(0.75 * (1 - ny) + 0.25 * Math.abs(nx - 0.5) * 2);
  }

  if (type === 6) {
    return clamp(0.72 * nx + 0.28 * (1 - ny));
  }

  const apexToBase = 1 - ny;
  const radial = clamp(
    Math.hypot(
      (x - cx) / (w * 0.5),
      (y - (bounds.maxY - h * 0.12)) / (h * 0.9)
    )
  );

  return clamp(0.62 * apexToBase + 0.38 * radial);
}

function getCellCentre(cell) {
  if (Number.isFinite(cell.x) && Number.isFinite(cell.y)) {
    return [cell.x, cell.y];
  }
  const vertices = cell.vertices || [];
  if (!vertices.length) return [0, 0];
  let x = 0;
  let y = 0;
  for (const point of vertices) {
    x += point[0];
    y += point[1];
  }
  return [x / vertices.length, y / vertices.length];
}

function compileCellMesh(model, sequence) {
  const cells = model?.cells || [];
  if (!cells.length) throw new Error("No editable heart cells were found in the SVG.");
  const byId = new Map(cells.map((cell) => [cell.id, cell]));
  const stageEntries = (sequence?.stages || []).slice().sort((a, b) => a.order - b.order);
  if (stageEntries.length !== 5) throw new Error("The uploaded sequence must contain five ordered stages.");

  const stageForCell = new Map();
  const progressForCell = new Map();
  let previousCentroid = null;

  stageEntries.forEach((stage, stageIndex) => {
    const selected = [];
    for (const ref of (stage.referenceCells || [])) {
      const cell = byId.get(ref.cellId);
      if (!cell || stageForCell.has(ref.cellId)) continue;
      selected.push({ cell, id: ref.cellId });
    }
    if (!selected.length) return;

    // Stage 1 starts at the centre of the SA node. Later stages enter at
    // the selected cell closest to the preceding stage's spatial centroid.
    let origin;
    if (stageIndex === 0) {
      const san = selected.filter(({ cell }) => /^(san|sinoatrial)/i.test(cell.region || ""));
      const seed = san.length ? san : selected;
      origin = seed.reduce((p, item) => {
        const [x, y] = getCellCentre(item.cell);
        p.x += x; p.y += y; return p;
      }, { x: 0, y: 0 });
      origin.x /= seed.length; origin.y /= seed.length;
    } else if (previousCentroid) {
      origin = selected.reduce((best, item) => {
        const [x, y] = getCellCentre(item.cell);
        const d = (x - previousCentroid.x) ** 2 + (y - previousCentroid.y) ** 2;
        return !best || d < best.d ? { x, y, d } : best;
      }, null);
    } else {
      const [x, y] = getCellCentre(selected[0].cell);
      origin = { x, y };
    }

    const positions = selected.map(({ cell }) => getCellCentre(cell));
    const distances = positions.map(([x, y]) => Math.hypot(x-origin.x, y-origin.y));
    const maxDistance = Math.max(1, ...distances);

    selected.forEach((item, i) => {
      stageForCell.set(item.id, stageIndex);
      progressForCell.set(item.id, distances[i] / maxDistance);
    });

    // The next stage approaches the centre of the current selected cell cloud.
    previousCentroid = positions.reduce((p, point) => {
      p.x += point[0]; p.y += point[1]; return p;
    }, { x: 0, y: 0 });
    previousCentroid.x /= positions.length;
    previousCentroid.y /= positions.length;
  });

  const active = [];
  for (const [id, stage] of stageForCell) {
    const cell = byId.get(id);
    if (cell?.vertices?.length >= 3) {
      active.push({ cell, stage, progress: progressForCell.get(id) });
    }
  }
  if (!active.length) {
    throw new Error("None of the sequence cell IDs matched the currently loaded heart SVG. Check that both use the same SVG version.");
  }

  let vertexCount = 0;
  active.forEach(({ cell }) => { vertexCount += (cell.vertices.length - 2) * 3; });
  const mesh = new Float32Array(vertexCount * 4);
  let cursor = 0;

  active.forEach(({ cell, stage, progress }) => {
    const vertices = cell.vertices;
    for (let i = 1; i < vertices.length - 1; i++) {
      for (const point of [vertices[0], vertices[i], vertices[i + 1]]) {
        mesh[cursor++] = point[0];
        mesh[cursor++] = point[1];
        mesh[cursor++] = stage;
        mesh[cursor++] = progress;
      }
    }
  });

  return { mesh, vertexCount, cellCount: active.length, sourceCellCount: cells.length };
}

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "Unknown shader compilation error";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl) {
  const vertex = createShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = createShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) || "Unable to link WebGL program";
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}


export default function AnimatedHeartWebGL({ time = 0, sequence }) {
  const hostRef = useRef(null);
  const stageRef = useRef(null);
  const backgroundRef = useRef(null);
  const webglRef = useRef(null);
  const glStateRef = useRef(null);
  const timeRef = useRef(time);

  const [status, setStatus] = useState("Loading heart geometry from GitHub…");
  const [cellCount, setCellCount] = useState(0);

  // Keep the original SVG aspect ratio while fitting the available panel.
  useEffect(() => {
    const host = hostRef.current;
    const stage = stageRef.current;
    if (!host || !stage) return;

    const aspect = HEART_WIDTH / HEART_HEIGHT;

    const resizeStage = () => {
      const hostWidth = host.clientWidth;
      const hostHeight = host.clientHeight;
      if (!hostWidth || !hostHeight) return;

      let width = hostWidth;
      let height = width / aspect;

      if (height > hostHeight) {
        height = hostHeight;
        width = height * aspect;
      }

      stage.style.width = `${width}px`;
      stage.style.height = `${height}px`;
    };

    const observer = new ResizeObserver(resizeStage);
    observer.observe(host);
    resizeStage();

    return () => observer.disconnect();
  }, []);

  // The Animation Builder owns the time value; this effect only updates uniforms.
  useEffect(() => {
    timeRef.current = time;
    const state = glStateRef.current;
    if (!state) return;

    const { gl, timeLocation, vertexCount } = state;
    gl.useProgram(state.program);
    gl.uniform1f(timeLocation, time);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
  }, [time]);

  // Load the same geometry model and SVG URL as the original Canvas implementation.
  useEffect(() => {
    let cancelled = false;
    let objectUrl = null;
    let gl = null;
    let program = null;
    let buffer = null;

    async function initialise() {
      try {
        const [model, response] = await Promise.all([
          loadHeartGeometry(HEART_SVG_URL),
          fetch(HEART_SVG_URL),
        ]);

        if (!response.ok) {
          throw new Error(`GitHub heart SVG request failed (${response.status}).`);
        }

        const svgText = await response.text();
        if (cancelled) return;

        const parsed = new DOMParser().parseFromString(svgText, "image/svg+xml");
        if (parsed.querySelector("parsererror")) {
          throw new Error("The GitHub heart asset returned invalid SVG markup.");
        }

        // Keep the anatomical background artwork, but remove the editable cell
        // layers from the static image. Individual cells appear only when the
        // GPU activation shader says they are active.
        const backgroundSvg = parsed.documentElement.cloneNode(true);
        backgroundSvg
          .querySelectorAll('g[data-editable-layer="true"]')
          .forEach((group) => group.remove());

        const cleanSvgText = new XMLSerializer().serializeToString(backgroundSvg);
        const image = new Image();
        objectUrl = URL.createObjectURL(
          new Blob([cleanSvgText], { type: "image/svg+xml" })
        );

        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new Error("The GitHub heart SVG could not be decoded as an image."));
          image.src = objectUrl;
        });

        if (cancelled) return;

        const background = backgroundRef.current;
        const bg = background?.getContext("2d");
        if (!bg) throw new Error("Could not initialise the heart background canvas.");

        background.width = HEART_WIDTH;
        background.height = HEART_HEIGHT;
        bg.clearRect(0, 0, HEART_WIDTH, HEART_HEIGHT);
        bg.drawImage(image, 0, 0, HEART_WIDTH, HEART_HEIGHT);

        const compiled = compileCellMesh(model, sequence);
        if (cancelled) return;

        const canvas = webglRef.current;
        gl = canvas?.getContext("webgl", {
          alpha: true,
          antialias: true,
          premultipliedAlpha: false,
          powerPreference: "high-performance",
        });

        if (!gl) {
          throw new Error("WebGL is unavailable in this browser. Enable hardware acceleration and reload.");
        }

        canvas.width = HEART_WIDTH;
        canvas.height = HEART_HEIGHT;
        gl.viewport(0, 0, HEART_WIDTH, HEART_HEIGHT);
        gl.clearColor(0, 0, 0, 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.DEPTH_TEST);

        program = createProgram(gl);
        gl.useProgram(program);

        buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, compiled.mesh, gl.STATIC_DRAW);

        const stride = 4 * Float32Array.BYTES_PER_ELEMENT;
        const positionLocation = gl.getAttribLocation(program, "a_position");
        const stageLocation = gl.getAttribLocation(program, "a_stage");
        const progressLocation = gl.getAttribLocation(program, "a_progress");

        gl.enableVertexAttribArray(positionLocation);
        gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(stageLocation);
        gl.vertexAttribPointer(stageLocation, 1, gl.FLOAT, false, stride, 2 * Float32Array.BYTES_PER_ELEMENT);
        gl.enableVertexAttribArray(progressLocation);
        gl.vertexAttribPointer(progressLocation, 1, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);

        const resolutionLocation = gl.getUniformLocation(program, "u_resolution");
        const timeLocation = gl.getUniformLocation(program, "u_time");
        const stageDurationLocation = gl.getUniformLocation(program, "u_stageDuration");
        const waveDurationLocation = gl.getUniformLocation(program, "u_waveDuration");
        const holdDurationLocation = gl.getUniformLocation(program, "u_holdDuration");

        gl.uniform2f(resolutionLocation, HEART_WIDTH, HEART_HEIGHT);
        gl.uniform1f(stageDurationLocation, 850.0);
        gl.uniform1f(waveDurationLocation, 650.0);
        gl.uniform1f(holdDurationLocation, 1050.0);

        glStateRef.current = {
          gl,
          program,
          buffer,
          vertexCount: compiled.vertexCount,
          timeLocation,
        };

        setCellCount(compiled.cellCount);
        setStatus("");

        gl.uniform1f(timeLocation, timeRef.current);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, compiled.vertexCount);
      } catch (error) {
        console.error("WebGL heart initialisation failed:", error);
        if (!cancelled) {
          setStatus(error?.message || "Unable to initialise the WebGL heart.");
        }
      }
    }

    initialise();

    return () => {
      cancelled = true;
      glStateRef.current = null;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (gl && buffer) gl.deleteBuffer(buffer);
      if (gl && program) gl.deleteProgram(program);
    };
  }, [sequence]);

  return (
    <div
      ref={hostRef}
      className="animation-heart-canvas-wrap animation-heart-webgl-wrap"
      style={{
        width: "100%",
        height: "100%",
        minHeight: 300,
        position: "relative",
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
          width: `${HEART_WIDTH}px`,
          height: `${HEART_HEIGHT}px`,
        }}
      >
        <canvas
          ref={backgroundRef}
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            display: "block",
            width: "100%",
            height: "100%",
          }}
        />
        <canvas
          ref={webglRef}
          aria-label="GPU-rendered cardiac activation"
          style={{
            position: "absolute",
            inset: 0,
            display: "block",
            width: "100%",
            height: "100%",
          }}
        />
      </div>

      {status && (
        <div className="animation-loading" style={{ position: "absolute", zIndex: 2 }}>
          {status}
        </div>
      )}

      <div className="animation-cell-count" style={{ position: "absolute", zIndex: 3 }}>
        {cellCount
          ? `${cellCount.toLocaleString()} sequence cells · WebGL GPU rendering`
          : "Preparing cell mesh…"}
      </div>
    </div>
  );
}
