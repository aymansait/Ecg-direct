
import { useEffect, useMemo, useState } from "react";
import "./BeatAnalyzer.css";

const LEADS = ["I", "II", "III", "aVR", "aVL", "aVF", "V1", "V2", "V3", "V4", "V5", "V6"];
const SAMPLE_RATE = 500;
const ECG_ID = "00033";

function detectRPeaks(data) {
  const lead = data.map((row) => row[1]);
  const max = Math.max(...lead);
  const min = Math.min(...lead);
  const threshold = min + (max - min) * 0.68;
  const refractory = Math.round(SAMPLE_RATE * 0.38);
  const candidates = [];

  for (let i = 2; i < lead.length - 2; i++) {
    if (
      lead[i] >= threshold &&
      lead[i] >= lead[i - 1] &&
      lead[i] > lead[i + 1]
    ) {
      if (
        !candidates.length ||
        i - candidates[candidates.length - 1] >= refractory
      ) {
        candidates.push(i);
      } else if (
        lead[i] > lead[candidates[candidates.length - 1]]
      ) {
        candidates[candidates.length - 1] = i;
      }
    }
  }

  return candidates;
}

function Waveform({
  values,
  lead,
  peakTimes,
  selectedStart,
  selectedEnd,
  duration,
  height = 72,
}) {
  const width = 1000;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const pad = 8;

  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y =
        height -
        pad -
        ((value - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const xFor = (seconds) =>
    Math.max(0, Math.min(width, (seconds / duration) * width));

  return (
    <div className="beat-lead-row">
      <div className="beat-lead-name">{lead}</div>
      <svg
        className="beat-wave"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Lead ${lead} waveform`}
      >
        <rect
          x={xFor(selectedStart)}
          y="0"
          width={Math.max(
            0,
            xFor(selectedEnd) - xFor(selectedStart)
          )}
          height={height}
          className="beat-selected-window"
        />
        {Array.from({ length: 21 }, (_, i) => (
          <line
            key={`v${i}`}
            x1={i * 50}
            x2={i * 50}
            y1="0"
            y2={height}
            className="beat-grid-line"
          />
        ))}
        <line
          x1="0"
          x2={width}
          y1={height / 2}
          y2={height / 2}
          className="beat-baseline"
        />
        <polyline points={points} className="beat-trace" />
        {peakTimes.map((time, i) => (
          <line
            key={i}
            x1={xFor(time)}
            x2={xFor(time)}
            y1="0"
            y2={height}
            className="beat-r-marker"
          />
        ))}
      </svg>
    </div>
  );
}

export default function BeatAnalyzer() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [startBeat, setStartBeat] = useState(3);
  const [endBeat, setEndBeat] = useState(8);
  const [visibleLeads, setVisibleLeads] = useState(LEADS);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}ecg/00033_hr.dat`);

        if (!response.ok) {
          throw new Error(
            `Could not load ECG ${ECG_ID} signal (${response.status}).`
          );
        }

        const buffer = await response.arrayBuffer();
        const samples = new Int16Array(buffer);

        if (samples.length % 12 !== 0) {
          throw new Error(
            "The ECG signal file has an unexpected sample count."
          );
        }

        const rows = [];

        for (let i = 0; i < samples.length; i += 12) {
          rows.push(Array.from(samples.slice(i, i + 12)));
        }

        if (!cancelled) setData(rows);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to load ECG recording.");
        }
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, []);

  const rPeaks = useMemo(
    () => (data ? detectRPeaks(data) : []),
    [data]
  );

  const beatBounds = useMemo(() => {
    if (!rPeaks.length) return [];

    return rPeaks.map((peak, index) => ({
      number: index + 1,
      peak,
      start:
        index === 0
          ? 0
          : Math.round((rPeaks[index - 1] + peak) / 2),
      end:
        index === rPeaks.length - 1
          ? data.length - 1
          : Math.round((peak + rPeaks[index + 1]) / 2),
    }));
  }, [rPeaks, data]);

  useEffect(() => {
    if (beatBounds.length) {
      setStartBeat((v) => Math.min(v, beatBounds.length));
      setEndBeat((v) =>
        Math.min(Math.max(v, 1), beatBounds.length)
      );
    }
  }, [beatBounds.length]);

  const selected = beatBounds.slice(
    Math.max(0, startBeat - 1),
    Math.max(startBeat, endBeat)
  );

  const selectedStart = selected.length
    ? selected[0].start / SAMPLE_RATE
    : 0;

  const selectedEnd = selected.length
    ? selected[selected.length - 1].end / SAMPLE_RATE
    : 0;

  const duration = data ? data.length / SAMPLE_RATE : 10;
  const selectedDuration = Math.max(
    0,
    selectedEnd - selectedStart
  );

  const toggleLead = (lead) =>
    setVisibleLeads((current) =>
      current.includes(lead)
        ? current.filter((item) => item !== lead)
        : [...current, lead]
    );

  const exportSelection = () => {
    const payload = {
      schemaVersion: 1,
      recordingId: ECG_ID,
      source: "PTB-XL records500",
      sampleRate: SAMPLE_RATE,
      selectedBeatNumbers: selected.map((beat) => beat.number),
      startSample: selected.length ? selected[0].start : null,
      endSample: selected.length
        ? selected[selected.length - 1].end
        : null,
      startTimeSeconds: selectedStart,
      endTimeSeconds: selectedEnd,
      durationMilliseconds: Math.round(selectedDuration * 1000),
      rPeakSamples: selected.map((beat) => beat.peak),
      leadNames: LEADS,
    };

    const blob = new Blob(
      [JSON.stringify(payload, null, 2)],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ECG-${ECG_ID}-beat-selection.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="beat-analyzer">
      <header className="beat-header">
        <div>
          <h2>Beat Analyzer</h2>
          <p>
            Inspect all 12 leads and select the beats for your animation.
          </p>
        </div>
        <div className="beat-recording-tag">
          <span /> ECG {ECG_ID} · 500 Hz · 10 seconds
        </div>
      </header>

      {error ? (
        <div className="beat-error">{error}</div>
      ) : !data ? (
        <div className="beat-loading">Loading ECG 00033…</div>
      ) : (
        <>
          <div className="beat-toolbar">
            <div className="beat-toolbar-group">
              <label>
                First beat
                <select
                  value={startBeat}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setStartBeat(v);
                    if (v > endBeat) setEndBeat(v);
                  }}
                >
                  {beatBounds.map((b) => (
                    <option key={b.number} value={b.number}>
                      {b.number}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Last beat
                <select
                  value={endBeat}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setEndBeat(v);
                    if (v < startBeat) setStartBeat(v);
                  }}
                >
                  {beatBounds.map((b) => (
                    <option key={b.number} value={b.number}>
                      {b.number}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Waveform scale
                <select
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                >
                  <option value="1">Fit 10 seconds</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2×</option>
                </select>
              </label>
            </div>

            <button
              className="beat-export"
              onClick={exportSelection}
              disabled={!selected.length}
            >
              Export beat selection
            </button>
          </div>

          <div className="beat-summary">
            <div>
              <strong>{selected.length}</strong>
              <span>beats selected</span>
            </div>
            <div>
              <strong>
                {selected.length
                  ? `${selectedStart.toFixed(2)}–${selectedEnd.toFixed(2)} s`
                  : "—"}
              </strong>
              <span>original recording time</span>
            </div>
            <div>
              <strong>{Math.round(selectedDuration * 1000)} ms</strong>
              <span>selected window</span>
            </div>
            <div>
              <strong>{rPeaks.length}</strong>
              <span>detected R peaks</span>
            </div>
          </div>

          <div className="beat-lead-filter">
            <span>Visible leads</span>
            {LEADS.map((lead) => (
              <button
                key={lead}
                className={
                  visibleLeads.includes(lead) ? "selected" : ""
                }
                onClick={() => toggleLead(lead)}
              >
                {lead}
              </button>
            ))}
            <button
              className="show-all"
              onClick={() => setVisibleLeads(LEADS)}
            >
              Show all
            </button>
          </div>

          <div
            className="beat-waveforms"
            style={{ "--beat-zoom": zoom }}
          >
            {LEADS.filter((lead) =>
              visibleLeads.includes(lead)
            ).map((lead) => {
              const index = LEADS.indexOf(lead);
              const values = data.map((row) => row[index]);
              const stride = Math.max(
                1,
                Math.floor(values.length / (1000 * zoom))
              );
              const displayValues = values.filter(
                (_, i) => i % stride === 0
              );

              return (
                <Waveform
                  key={lead}
                  values={displayValues}
                  lead={lead}
                  peakTimes={rPeaks.map(
                    (p) => p / SAMPLE_RATE
                  )}
                  selectedStart={selectedStart}
                  selectedEnd={selectedEnd}
                  duration={duration}
                />
              );
            })}
          </div>

          <div className="beat-footer">
            <span>Green shading = selected beat range</span>
            <span>
              Vertical markers = automatically detected R peaks
              (review before use)
            </span>
          </div>
        </>
      )}
    </section>
  );
}
