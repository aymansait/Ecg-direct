
import React, { useEffect, useRef, useState } from "react";
import { loadAllECGs, LEAD_NAMES } from "./normalECG";
import "./ECGViewer.css";

const PX_PER_MM = 6;
const DEFAULT_ZOOM = 1;
const PAPER_SPEED = 25;
const DISPLAY_GAIN = 10;

const CHART_HEIGHT = 144;
const BASELINE_Y = CHART_HEIGHT / 2;
const LENS_SIZE = 140;

function detectRPeaks(values, sampleRate) {
  if (!values?.length) return [];

  const sorted = Array.from(values).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const maximum = sorted[Math.floor(sorted.length * 0.99)];
  const threshold = median + (maximum - median) * 0.35;
  const minDistance = Math.floor(sampleRate * 0.35);

  const peaks = [];

  for (let i = 1; i < values.length - 1; i++) {
    if (
      values[i] > threshold &&
      values[i] >= values[i - 1] &&
      values[i] > values[i + 1]
    ) {
      const previous = peaks[peaks.length - 1];

      if (previous === undefined || i - previous >= minDistance) {
        peaks.push(i);
      } else if (values[i] > values[previous]) {
        peaks[peaks.length - 1] = i;
      }
    }
  }

  return peaks;
}

function getInitialWindow(reference) {
  if (!reference) return { start: 0, end: 3 };

  const peaks = detectRPeaks(
    reference.leads.II,
    reference.sampleRate
  );

  if (peaks.length >= 3) {
    const start = Math.max(
      0,
      peaks[0] / reference.sampleRate - 0.25
    );

    const end = Math.min(
      reference.duration,
      peaks[2] / reference.sampleRate + 0.45
    );

    return { start, end };
  }

  return { start: 0, end: 3 };
}

function drawECG(canvas, recording, lead, startTime, zoom) {
  if (!canvas || !recording) return;

  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const dpr = window.devicePixelRatio || 1;

  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const width = rect.width;
  const height = rect.height;

  const pxPerMm = PX_PER_MM * zoom;
  const pxPerSecond = PAPER_SPEED * pxPerMm;
  const pxPerMv = DISPLAY_GAIN * pxPerMm;

  ctx.fillStyle = "#fffafa";
  ctx.fillRect(0, 0, width, height);

  // Minor grid: 1 mm.
  ctx.beginPath();
  ctx.strokeStyle = "#f3dede";
  ctx.lineWidth = 0.7;

  const minorSpacing = pxPerMm;
  const firstX = -((startTime * pxPerSecond) % minorSpacing);

  for (let x = firstX; x <= width; x += minorSpacing) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }

  for (let y = 0; y <= height; y += minorSpacing) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }

  ctx.stroke();

  // Major grid: 5 mm.
  ctx.beginPath();
  ctx.strokeStyle = "#dfb0b0";
  ctx.lineWidth = 1;

  const majorSpacing = pxPerMm * 5;
  const majorFirstX = -((startTime * pxPerSecond) % majorSpacing);

  for (let x = majorFirstX; x <= width; x += majorSpacing) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }

  for (let y = 0; y <= height; y += majorSpacing) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }

  ctx.stroke();

  // No additional baseline axis.

  const values = recording.leads[lead];
  if (!values) return;

  const sampleRate = recording.sampleRate;

  const firstSample = Math.max(
    0,
    Math.floor(startTime * sampleRate)
  );

  const lastSample = Math.min(
    values.length - 1,
    Math.ceil(
      (startTime + width / pxPerSecond) * sampleRate
    )
  );

  // Original, unfiltered signal.
  ctx.beginPath();
  ctx.strokeStyle = "#202020";
  ctx.lineWidth = 1.4;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  let started = false;

  for (let i = firstSample; i <= lastSample; i++) {
    const time = i / sampleRate;
    const voltage = values[i];

    const x = (time - startTime) * pxPerSecond;
    const y = BASELINE_Y - voltage * pxPerMv;

    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  }

  ctx.stroke();
}

function MagnifierLens({
  sourceRef,
  position,
  magnification,
  redrawKey,
}) {
  const lensRef = useRef(null);

  useEffect(() => {
    const source = sourceRef.current;
    const lens = lensRef.current;

    if (!source || !lens || !position) return;

    const dpr = window.devicePixelRatio || 1;
    const size = LENS_SIZE;

    lens.width = size * dpr;
    lens.height = size * dpr;

    const ctx = lens.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, size, size);

    // Circular clipping.
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = "#fffafa";
    ctx.fillRect(0, 0, size, size);

    const sourceWidth = source.width;
    const sourceHeight = source.height;

    const cropSize = (size * dpr) / magnification;

    const centerX = position.x * dpr;
    const centerY = position.y * dpr;

    const sx = Math.max(
      0,
      Math.min(sourceWidth - cropSize, centerX - cropSize / 2)
    );

    const sy = Math.max(
      0,
      Math.min(sourceHeight - cropSize, centerY - cropSize / 2)
    );

    const sw = Math.min(cropSize, sourceWidth);
    const sh = Math.min(cropSize, sourceHeight);

    ctx.drawImage(
      source,
      sx,
      sy,
      sw,
      sh,
      0,
      0,
      size,
      size
    );

    ctx.restore();
  }, [sourceRef, position, magnification, redrawKey]);

  if (!position) return null;

  return (
    <canvas
      ref={lensRef}
      className="ecg-magnifier-lens"
      style={{
        left: position.x - LENS_SIZE / 2,
        top: position.y - LENS_SIZE / 2,
        width: LENS_SIZE,
        height: LENS_SIZE,
      }}
    />
  );
}

function ECGCanvas({
  recording,
  lead,
  startTime,
  zoom,
  magnifierOn,
  magnification,
}) {
  const canvasRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [lensPosition, setLensPosition] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const observer = new ResizeObserver((entries) => {
      setWidth(entries[0].contentRect.width);
    });

    observer.observe(containerRef.current);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!width || !recording) return;

    drawECG(
      canvasRef.current,
      recording,
      lead,
      startTime,
      zoom
    );
  }, [recording, lead, startTime, zoom, width]);

  useEffect(() => {
    setLensPosition(null);
  }, [magnifierOn, recording, lead, startTime]);

  const handlePointerMove = (event) => {
    if (!magnifierOn) return;

    const rect = event.currentTarget.getBoundingClientRect();

    const x = Math.max(
      0,
      Math.min(rect.width, event.clientX - rect.left)
    );

    const y = Math.max(
      0,
      Math.min(rect.height, event.clientY - rect.top)
    );

    setLensPosition({ x, y });
  };

  const handlePointerLeave = (event) => {
    if (event.pointerType === "mouse") {
      setLensPosition(null);
    }
  };

  const handlePointerUp = () => {
    setLensPosition(null);
  };

  return (
    <div
      className={`calibrated-chart ${
        magnifierOn ? "magnifier-active" : ""
      }`}
      ref={containerRef}
      style={{ height: CHART_HEIGHT }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <canvas
        ref={canvasRef}
        className="calibrated-canvas"
        aria-label={`${recording.label}, lead ${lead}`}
      />

      {magnifierOn && (
        <MagnifierLens
          sourceRef={canvasRef}
          position={lensPosition}
          magnification={magnification}
          redrawKey={`${lead}-${startTime}-${zoom}-${width}`}
        />
      )}
    </div>
  );
}

function RecordingRow({
  recording,
  lead,
  startTime,
  zoom,
  isReference,
  magnifierOn,
  magnification,
}) {
  return (
    <section className="calibrated-recording">
      <div className="calibrated-recording-label">
        <span>{recording.id.slice(-3)}</span>
        {isReference && <span className="reference-dot" />}
      </div>

      <ECGCanvas
        recording={recording}
        lead={lead}
        startTime={startTime}
        zoom={zoom}
        magnifierOn={magnifierOn}
        magnification={magnification}
      />
    </section>
  );
}

export default function ECGViewer({
  scrollPosition = 0,
  onScrollPositionChange = () => {},
}) {
  const [recordings, setRecordings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [lead, setLead] = useState("II");

  // Overall ECG display remains at 2x.
  const zoom = DEFAULT_ZOOM;

  // Independent magnifier settings.
  const [magnifierOn, setMagnifierOn] = useState(false);
  const [magnification, setMagnification] = useState(2);

  const [chartWidth, setChartWidth] = useState(0);
  const recordingsContainerRef = useRef(null);
  const initialPositionSet = useRef(false);

  const referenceId = "00033";

  // Load recordings.
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        setError("");

        const data = await loadAllECGs();

        if (!cancelled) {
          setRecordings(data);
          initialPositionSet.current = false;
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.message || "Unable to load ECG recordings."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, []);

  // Measure chart width.
  useEffect(() => {
    const container = recordingsContainerRef.current;
    if (!container) return;

    const updateWidth = () => {
      const chart = container.querySelector(".calibrated-chart");

      if (chart) {
        setChartWidth(chart.clientWidth);
      }
    };

    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    updateWidth();

    return () => observer.disconnect();
  }, [recordings]);

  const recordingDuration = recordings.length
    ? Math.min(...recordings.map((recording) => recording.duration))
    : 0;

  const visibleSeconds =
    chartWidth > 0
      ? chartWidth / (PAPER_SPEED * PX_PER_MM * zoom)
      : 0;

  const maxStartTime = Math.max(
    0,
    recordingDuration - visibleSeconds
  );

  const startTime =
    Math.min(1, Math.max(0, scrollPosition)) * maxStartTime;

  // Set initial position to first three R waves.
  useEffect(() => {
    if (
      !recordings.length ||
      !chartWidth ||
      initialPositionSet.current
    ) {
      return;
    }

    const reference = recordings.find(
      (item) => item.id === referenceId
    );

    const initialWindow = getInitialWindow(reference);

    const maximum = Math.max(
      0,
      recordingDuration -
        chartWidth / (PAPER_SPEED * PX_PER_MM * zoom)
    );

    onScrollPositionChange(
      maximum > 0
        ? Math.min(1, initialWindow.start / maximum)
        : 0
    );

    initialPositionSet.current = true;
  }, [
    recordings,
    chartWidth,
    recordingDuration,
    onScrollPositionChange,
  ]);

  if (loading) {
    return (
      <div className="ecg-comparison">
        Loading calibrated ECGs...
      </div>
    );
  }

  if (error) {
    return (
      <div className="ecg-comparison comparison-error">
        <strong>ECG loading error</strong>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="ecg-comparison">
      <header className="calibrated-header">
        <div>
          <h2>ECG Comparison</h2>
          <p>Standard calibration · Raw recordings</p>
        </div>

        <div className="calibration-info">
          <strong>25 mm/s</strong>
          <strong>10 mm/mV</strong>
        </div>
      </header>

      <div className="calibrated-controls">
        <label>
          Lead
          <select
            value={lead}
            onChange={(event) => setLead(event.target.value)}
          >
            {LEAD_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Magnify
          <select
            value={magnification}
            onChange={(event) =>
              setMagnification(Number(event.target.value))
            }
            disabled={!magnifierOn}
          >
            {[1.5, 2, 2.5, 3, 4].map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className={`magnifier-toggle ${
            magnifierOn ? "active" : ""
          }`}
          onClick={() => {
            setMagnifierOn((previous) => !previous);
          }}
          aria-label={
            magnifierOn ? "Turn magnifier off" : "Turn magnifier on"
          }
          aria-pressed={magnifierOn}
          title={magnifierOn ? "Magnifier on" : "Magnifier off"}
        >
          ⌕
        </button>
      </div>

      <div
        className="calibrated-recordings"
        ref={recordingsContainerRef}
      >
        {recordings.map((recording) => (
          <RecordingRow
            key={recording.id}
            recording={recording}
            lead={lead}
            startTime={startTime}
            zoom={zoom}
            isReference={recording.id === referenceId}
            magnifierOn={magnifierOn}
            magnification={magnification}
          />
        ))}
      </div>

      <footer className="calibrated-footer">
        <span>1 small square = 40 ms horizontally</span>
        <span>1 small square = 0.1 mV vertically</span>
      </footer>
    </div>
  );
}
