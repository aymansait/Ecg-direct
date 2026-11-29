
import { useEffect, useMemo, useRef, useState } from "react";
import {
  loadHeartGeometry,
  HEART_SVG_URL,
  HEART_WIDTH,
  HEART_HEIGHT,
} from "../engine/heartGeometry";
import { loadECG, RECORDINGS } from "./normalECG";
import "./AnimationBuilder.css";
import ProfileHeartWebGL from "./ProfileHeartWebGL";

const LEADS = [
  "I", "II", "III", "aVR", "aVL", "aVF",
  "V1", "V2", "V3", "V4", "V5", "V6",
];

const SAMPLE_RATE = 500;
const START_SAMPLE = 598;
const END_SAMPLE = 2577;
const DURATION = ((END_SAMPLE - START_SAMPLE) / SAMPLE_RATE) * 1000;

const R_PEAKS = [790, 1186, 1586, 1978, 2375].map(
  (sample) =>
    ((sample - START_SAMPLE) / SAMPLE_RATE) * 1000
);

const SPEEDS = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 1, 1.5];

const COLORS = {
  atrial: "#27a9e0",
  conduction: "#f4bd45",
  septum: "#ff8a45",
  ventricle: "#f05252",
  repolarising: "#39c6a0",
};

function beatEvents(r) {
  return {
    pStart: r - 190,
    pEnd: r - 104,
    avStart: r - 104,
    qrsStart: r - 34,
    qrsEnd: r + 54,
    stEnd: r + 191,
    tEnd: r + 351,
  };
}

const BEATS = R_PEAKS.map(beatEvents);

const clamp = (v, a = 0, b = 1) =>
  Math.max(a, Math.min(b, v));

const norm = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

function classifyRegion(region) {
  const n = norm(region);

  if (/sinoatrial|sanode|sinusnode|san/.test(n)) return "san";

  if (
    /bachmann|interatrial|internodal|rightatri|leftatri|atrium|atria|ra|la/.test(n)
  ) {
    return "atrial";
  }

  if (/avnode|atrioventricularnode/.test(n)) return "av";
  if (/bundleofhis|hisbundle|his/.test(n)) return "his";
  if (/leftbundle|rightbundle|bundlebranch/.test(n)) return "bundle";
  if (/purkinje/.test(n)) return "purkinje";
  if (/septum|interventricular/.test(n)) return "septum";

  if (
    /ventric|myocardium|freewall|epicard|endocard/.test(n)
  ) {
    return "ventricle";
  }

  return "unknown";
}

function getBounds(cells) {
  return cells.reduce(
    (b, c) => ({
      minX: Math.min(b.minX, c.x),
      maxX: Math.max(b.maxX, c.x),
      minY: Math.min(b.minY, c.y),
      maxY: Math.max(b.maxY, c.y),
    }),
    {
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity,
    }
  );
}

/*
 * Assigns individual activation timings to cells.
 * This creates a travelling wavefront rather than
 * switching an entire anatomical region on simultaneously.
 */
function makeCellTimings(model) {
  const groups = new Map();

  for (const cell of model.cells) {
    const type = classifyRegion(cell.region);

    if (!groups.has(type)) groups.set(type, []);

    groups.get(type).push(cell);
  }

  const timed = [];

  for (const [type, cells] of groups) {
    if (type === "unknown") continue;

    const b = getBounds(cells);

    const h = Math.max(1, b.maxY - b.minY);
    const w = Math.max(1, b.maxX - b.minX);
    const cx = (b.minX + b.maxX) / 2;

    for (const cell of cells) {
      const x = (cell.x - b.minX) / w;
      const y = (cell.y - b.minY) / h;

      let progress = 0;

      if (type === "san") {
        progress = 0;
      } else if (type === "atrial") {
        const horizontal = cell.x >= cx ? x : 1 - x;

        progress = clamp(
          0.68 * (1 - y) + 0.32 * horizontal
        );
      } else if (type === "av" || type === "his") {
        progress = clamp(0.5 * x + 0.5 * (1 - y));
      } else if (type === "bundle" || type === "purkinje") {
        progress = clamp(
          0.75 * (1 - y) + 0.25 * Math.abs(x - 0.5) * 2
        );
      } else if (type === "septum") {
        progress = clamp(0.72 * x + 0.28 * (1 - y));
      } else {
        const apexToBase = 1 - y;

        const radial = clamp(
          Math.hypot(
            (cell.x - cx) / (w * 0.5),
            (cell.y - (b.maxY - h * 0.12)) / (h * 0.9)
          )
        );

        progress = clamp(
          0.62 * apexToBase + 0.38 * radial
        );
      }

      timed.push({ cell, type, progress });
    }
  }

  return timed;
}

function getCellState(item, t, beat) {
  const { type, progress } = item;
  const e = beat;

  let start = e.qrsStart;
  let end = e.qrsEnd;
  let color = COLORS.ventricle;

  if (type === "san") {
    start = e.pStart;
    end = e.pStart + 5;
    color = COLORS.atrial;
  } else if (type === "atrial") {
    start = e.pStart + 2;
    end = e.pEnd;
    color = COLORS.atrial;
  } else if (type === "av") {
    start = e.pEnd - 20;
    end = e.avStart + 38;
    color = COLORS.conduction;
  } else if (type === "his") {
    start = e.qrsStart - 28;
    end = e.qrsStart + 4;
    color = COLORS.conduction;
  } else if (type === "bundle") {
    start = e.qrsStart - 18;
    end = e.qrsStart + 22;
    color = COLORS.conduction;
  } else if (type === "purkinje") {
    start = e.qrsStart - 8;
    end = e.qrsStart + 25;
    color = COLORS.conduction;
  } else if (type === "septum") {
    start = e.qrsStart;
    end = e.qrsStart + 34;
    color = COLORS.septum;
  } else {
    start = e.qrsStart + 8;
    end = e.qrsEnd;
    color = COLORS.ventricle;
  }

  const onset = start + progress * Math.max(1, end - start);

  let repolStart;
  let repolEnd;

  if (type === "atrial" || type === "san") {
    repolStart = e.pEnd + 28 + progress * 12;
    repolEnd = e.qrsStart + 12 + progress * 8;
  } else if (
    ["av", "his", "bundle", "purkinje"].includes(type)
  ) {
    repolStart = e.qrsStart + 20;
    repolEnd = e.qrsEnd + 5;
  } else {
    repolStart = e.stEnd + 5 + (1 - progress) * 55;
    repolEnd = e.tEnd - 12 + (1 - progress) * 18;
  }

  let active = false;
  let wave = false;

  if (t >= onset && t < repolStart) {
    active = true;
    wave = t - onset < 18;
  }

  if (t >= repolStart && t < repolEnd) {
    active = true;
    color = COLORS.repolarising;
    wave = t - repolStart < 20;
  }

  if (t >= repolEnd) {
    active = false;
  }

  return { active, wave, color };
}

function AnimatedHeart({ time }) {
  const canvasRef = useRef(null);
  const modelRef = useRef(null);
  const imageRef = useRef(null);
  const timedRef = useRef([]);

  const [status, setStatus] = useState("Loading heart anatomy…");
  const [cellCount, setCellCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function initialise() {
      try {
        const [model, image] = await Promise.all([
          loadHeartGeometry(HEART_SVG_URL),
          new Promise((resolve, reject) => {
            const img = new Image();

            img.onload = () => resolve(img);
            img.onerror = () =>
              reject(new Error("Heart SVG artwork failed to load."));

            img.src = HEART_SVG_URL;
          }),
        ]);

        if (cancelled) return;

        modelRef.current = model;
        imageRef.current = image;
        timedRef.current = makeCellTimings(model);

        setCellCount(timedRef.current.length);

        setStatus(
          timedRef.current.length
            ? ""
            : "No recognised activation regions found. Check SVG region IDs."
        );
      } catch (error) {
        if (!cancelled) setStatus(error.message);
      }
    }

    initialise();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const model = modelRef.current;
    const image = imageRef.current;

    if (!canvas || !model || !image) return;

    const ctx = canvas.getContext("2d");

    canvas.width = HEART_WIDTH;
    canvas.height = HEART_HEIGHT;

    ctx.clearRect(0, 0, HEART_WIDTH, HEART_HEIGHT);
    ctx.drawImage(image, 0, 0, HEART_WIDTH, HEART_HEIGHT);

    const beat = BEATS.reduce(
      (chosen, b) => (time >= b.pStart ? b : chosen),
      BEATS[0]
    );

    for (const item of timedRef.current) {
      const state = getCellState(item, time, beat);

      if (!state.active) continue;

      const vertices = item.cell.vertices;

      ctx.beginPath();

      vertices.forEach(([x, y], index) => {
        if (index) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });

      ctx.closePath();

      ctx.fillStyle = state.color;
      ctx.globalAlpha = state.wave ? 1 : 0.88;
      ctx.fill();

      if (state.wave) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;
  }, [time, status]);

  return (
    <div className="animation-heart-canvas-wrap">
      <canvas
        ref={canvasRef}
        aria-label="Cell-by-cell cardiac activation wavefront"
      />

      {status && (
        <div className="animation-loading">{status}</div>
      )}

      <div className="animation-cell-count">
        {cellCount.toLocaleString()} animated cells
      </div>
    </div>
  );
}

function ECGTrace({ samples, time, lead }) {
  const scrollRef = useRef(null);

  // Fixed SVG height. The ECG grid and waveform share this
  // exact coordinate system and are never independently stretched.
  const height = 500;
  const middle = height / 2;

  // Display calibration:
  // 1 mm = 16 screen pixels
  // 25 mm/s = 400 screen pixels/second
  // 10 mm/mV = 160 screen pixels/mV
  const pxPerMm = 16;
  const pxPerMv = 10 * pxPerMm;
  const pxPerSecond = 25 * pxPerMm;

  const values = useMemo(
    () =>
      samples
        ? Array.from(samples.slice(START_SAMPLE, END_SAMPLE))
        : [],
    [samples]
  );

  const chartWidth = Math.max(
    1,
    (values.length / SAMPLE_RATE) * pxPerSecond
  );

  // Convert each original ECG sample to an SVG point.
  // Array.from is intentional: typed-array map() would coerce
  // the coordinate strings back into numbers.
  const points = useMemo(
    () =>
      Array.from(values, (value, index) => {
        const x = (index / SAMPLE_RATE) * pxPerSecond;
        const y = middle - value * pxPerMv;

        return `${x.toFixed(2)},${y.toFixed(2)}`;
      }).join(" "),
    [values]
  );

  const reveal = Math.min(
    chartWidth,
    (time / 1000) * pxPerSecond
  );

  // Keep the playback cursor visible while the ECG moves forward.
  useEffect(() => {
    const viewport = scrollRef.current;
    if (!viewport) return;

    const target = Math.max(
      0,
      reveal - viewport.clientWidth * 0.75
    );

    viewport.scrollLeft = Math.min(
      target,
      Math.max(0, chartWidth - viewport.clientWidth)
    );
  }, [reveal, chartWidth]);

  // Both grid axes use identical 16 px spacing.
  const verticalLines = Array.from(
    { length: Math.ceil(chartWidth / pxPerMm) + 1 },
    (_, index) => index * pxPerMm
  );

  const horizontalLines = Array.from(
    { length: Math.ceil(height / pxPerMm) + 1 },
    (_, index) => index * pxPerMm
  );

  return (
    <div className="animation-ecg-chart">
      <div className="animation-ecg-meta">
        <strong>Lead {lead}</strong>
        <span>500 Hz · 25 mm/s · 10 mm/mV</span>
      </div>

      <div className="animation-ecg-scroll" ref={scrollRef}>
        <svg
          viewBox={`0 0 ${chartWidth} ${height}`}
          width={chartWidth}
          height={height}
          style={{
            display: "block",
            width: `${chartWidth}px`,
            height: `${height}px`,
            minWidth: `${chartWidth}px`,
            minHeight: `${height}px`,
            flex: "none",
          }}
          preserveAspectRatio="none"
        >
          <defs>
            <clipPath id="animationEcgReveal">
              <rect
                x="0"
                y="0"
                width={reveal}
                height={height}
              />
            </clipPath>
          </defs>

          {verticalLines.map((x) => (
            <line
              key={`v${x}`}
              x1={x}
              x2={x}
              y1="0"
              y2={height}
              className={
                Math.round(x / pxPerMm) % 5 === 0
                  ? "ecg-grid-major"
                  : "ecg-grid-minor"
              }
            />
          ))}

          {horizontalLines.map((y) => (
            <line
              key={`h${y}`}
              x1="0"
              x2={chartWidth}
              y1={y}
              y2={y}
              className={
                Math.round(y / pxPerMm) % 5 === 0
                  ? "ecg-grid-major"
                  : "ecg-grid-minor"
              }
            />
          ))}

          <polyline
            points={points}
            className="animation-ecg-trace"
            clipPath="url(#animationEcgReveal)"
          />

          <line
            x1={reveal}
            x2={reveal}
            y1="0"
            y2={height}
            className="animation-ecg-cursor"
          />
        </svg>
      </div>

      <div className="animation-ecg-scale">
        <span>Start of selected segment</span>
        <span>{Math.round(time)} ms</span>
        <span>{Math.round(DURATION)} ms total</span>
      </div>
    </div>
  );
}

export default function AnimationBuilder() {
  const [lead, setLead] = useState("II");
  const [channels, setChannels] = useState(null);
  const [error, setError] = useState("");

  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);

  useEffect(() => {
    let cancelled = false;

    async function loadSelectedECG() {
      try {
        const recording = RECORDINGS.find(
          (item) => item.id === "00033"
        );

        if (!recording) {
          throw new Error("ECG 00033 is not configured.");
        }

        const result = await loadECG(recording);

        if (!cancelled) setChannels(result.leads);
      } catch (error) {
        if (!cancelled) {
          setError(
            error.message || "Unable to load ECG 00033."
          );
        }
      }
    }

    loadSelectedECG();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!playing) return;

    let previous = performance.now();
    let frame;

    const tick = (now) => {
      const delta = (now - previous) * speed;
      previous = now;

      setTime((current) => {
        const next = current + delta;

        if (next >= DURATION) {
          setPlaying(false);
          return DURATION;
        }

        return next;
      });

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [playing, speed]);

  const play = () => {
    if (time >= DURATION) setTime(0);
    setPlaying(true);
  };

  const replay = () => {
    setPlaying(false);
    setTime(0);
    requestAnimationFrame(() => setPlaying(true));
  };

  const activeBeat = R_PEAKS.filter(
    (r) => time >= ((r - START_SAMPLE) / SAMPLE_RATE) * 1000
  ).length;

  const leadKey =
    ({ aVR: "AVR", aVL: "AVL", aVF: "AVF" })[lead] || lead;

  return (
    <section className="animation-builder">
      <header className="animation-builder-header">
        <div>
          <h2>Animation Builder</h2>
          <p>
            ECG 00033 · Original beats 3–7 · Five-beat NSR trial
          </p>
        </div>

        <span className="animation-version">
          NSR · Wavefront V1.1
        </span>
      </header>

      <div className="animation-builder-main">
        <div className="animation-heart-panel">
          <div className="animation-panel-title">
            <strong>Cardiac activation</strong>
            <span>
              {Math.round(time)} / {Math.round(DURATION)} ms
              {" · "}
              Beat {Math.min(5, Math.max(1, activeBeat))}/5
            </span>
          </div>

          <div className="animation-heart-stage">
            <ProfileHeartWebGL time={time} />
          </div>

          <div className="animation-controls">
            <button
              onClick={
                playing ? () => setPlaying(false) : play
              }
            >
              {playing ? "Pause" : "Play"}
            </button>

            <button onClick={replay}>Replay</button>

            <button
              className="secondary"
              onClick={() => {
                setPlaying(false);
                setTime(0);
              }}
            >
              Reset
            </button>

            <label>
              Speed
              <select
                value={speed}
                onChange={(event) =>
                  setSpeed(Number(event.target.value))
                }
              >
                {SPEEDS.map((value) => (
                  <option key={value} value={value}>
                    {value}×
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="animation-scrubber">
            <div>
              <span>0 ms</span>
              <strong>{Math.round(time)} ms</strong>
              <span>{Math.round(DURATION)} ms</span>
            </div>

            <input
              type="range"
              min="0"
              max={DURATION}
              step="1"
              value={time}
              onChange={(event) => {
                setPlaying(false);
                setTime(Number(event.target.value));
              }}
            />
          </div>
        </div>

        <div className="animation-ecg-panel">
          <div className="animation-panel-title">
            <strong>Dynamic ECG · Five selected beats</strong>

            <label>
              Lead
              <select
                value={lead}
                onChange={(event) => setLead(event.target.value)}
              >
                {LEADS.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>

          {error ? (
            <div className="animation-error">{error}</div>
          ) : !channels ? (
            <div className="animation-loading">
              Loading ECG 00033…
            </div>
          ) : (
            <ECGTrace
              samples={channels[leadKey]}
              time={time}
              lead={lead}
            />
          )}

          <div className="animation-ecg-note">
            Original waveform amplitudes · Shared timeline ·
            Progressive ECG reveal
          </div>
        </div>
      </div>
    </section>
  );
}
