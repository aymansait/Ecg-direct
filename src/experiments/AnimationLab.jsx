
import { useEffect, useMemo, useState } from "react";
import AnimatedHeartWebGL from "../ecg/AnimatedHeartWebGL";
import { loadHeartGeometry } from "../engine/heartGeometry";
import "./AnimationLab.css";

const SAMPLE_RATE = 500;
const START_SAMPLE = 598;
const END_SAMPLE = 2577;

const DURATION =
  ((END_SAMPLE - START_SAMPLE) / SAMPLE_RATE) * 1000;

const R_PEAKS = [790, 1186, 1586, 1978, 2375].map(
  sample => ((sample - START_SAMPLE) / SAMPLE_RATE) * 1000
);

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2];

function classify(region) {
  const n = String(region || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  if (/sinoatrial|sanode|sinusnode|san/.test(n)) return 0;

  if (/bachmann|interatrial|internodal|rightatri|leftatri|atrium|atria/.test(n)) return 1;

  if (/avnode|atrioventricularnode/.test(n)) return 2;

  if (/bundleofhis|hisbundle/.test(n)) return 3;

  if (/leftbundle|rightbundle|bundlebranch/.test(n)) return 3;

  if (/purkinje/.test(n)) return 3;

  if (/septum|interventricular/.test(n)) return 4;

  if (/ventric|myocardium|freewall|epicard|endocard/.test(n)) return 4;

  return -1;
}

function buildFiveStageSequence(cells) {
  const names = [
    "SA Node and Atrial Activation",
    "Atrial to AV Nodal Conduction",
    "AV Node and His Conduction",
    "Bundle Branch and Purkinje Activation",
    "Septal and Ventricular Activation",
  ];

  const stages = names.map((name, index) => ({
    id: `ecg-00033-stage-${index + 1}`,
    name,
    order: index + 1,
    referenceCells: [],
  }));

  cells.forEach(cell => {
    const type = classify(cell.region);

    if (type < 0) return;

    stages[type].referenceCells.push({
      cellId: cell.id,
      region: cell.region,
      x: cell.x,
      y: cell.y,
    });
  });

  // The renderer requires exactly five stages.
  // If a region is absent in the SVG, keep the stage valid but empty.
  return {
    schemaVersion: 1,
    id: "ecg-00033-experiment",
    name: "ECG 00033 Normal Sinus Rhythm",
    anatomy: {
      id: "cardiac-model-assets-heart",
      width: 752,
      height: 760,
    },
    stages,
  };
}

function phaseAt(time) {
  let r = R_PEAKS[0];
  let beat = 1;

  for (let i = 0; i < R_PEAKS.length; i++) {
    if (time >= R_PEAKS[i] - 190) {
      r = R_PEAKS[i];
      beat = i + 1;
    }
  }

  const t = time - r;

  if (t < -104) return ["Atrial depolarisation", beat];
  if (t < -34) return ["AV nodal delay and conduction", beat];
  if (t < 54) return ["Ventricular depolarisation", beat];
  if (t < 191) return ["ST segment", beat];
  if (t < 351) return ["Ventricular repolarisation", beat];

  return ["TP interval", beat];
}

export default function AnimationLab() {
  const [sequence, setSequence] = useState(null);
  const [error, setError] = useState("");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);

  useEffect(() => {
    let cancelled = false;

    async function prepare() {
      try {
        const model = await loadHeartGeometry();

        if (cancelled) return;

        const result = buildFiveStageSequence(model.cells);

        const populated = result.stages.filter(
          stage => stage.referenceCells.length > 0
        );

        if (!populated.length) {
          throw new Error("No recognised activation regions were found.");
        }

        setSequence(result);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }

    prepare();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!playing) return;

    let previous = performance.now();
    let frame;

    const tick = now => {
      const delta = (now - previous) * speed;
      previous = now;

      setTime(current => {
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

  const [phase, beat] = useMemo(
    () => phaseAt(time),
    [time]
  );

  function replay() {
    setPlaying(false);
    setTime(0);
    requestAnimationFrame(() => setPlaying(true));
  }

  return (
    <main className="animation-lab">
      <header className="animation-lab__header">
        <div>
          <p className="animation-lab__eyebrow">
            EXPERIMENT 01
          </p>
          <h2>Normal Sinus Rhythm</h2>
          <p>ECG 00033 · 500 Hz · Five selected beats</p>
        </div>
      </header>

      <section className="animation-lab__stage">
        {error ? (
          <p>{error}</p>
        ) : !sequence ? (
          <p>Preparing cardiac anatomy...</p>
        ) : (
          <AnimatedHeartWebGL
            time={time}
            sequence={sequence}
          />
        )}
      </section>

      <section className="animation-lab__phase">
        <div>
          <span>CURRENT PHASE</span>
          <h3>{phase}</h3>
        </div>

        <div>
          <span>BEAT</span>
          <h3>{beat} / 5</h3>
        </div>
      </section>

      <section className="animation-lab__controls">
        <div className="animation-lab__buttons">
          <button
            onClick={() => {
              if (time >= DURATION) setTime(0);
              setPlaying(!playing);
            }}
            disabled={!sequence}
          >
            {playing ? "Pause" : "Play"}
          </button>

          <button onClick={replay} disabled={!sequence}>
            Replay
          </button>

          <button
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
              onChange={e => setSpeed(Number(e.target.value))}
            >
              {SPEEDS.map(value => (
                <option key={value} value={value}>
                  {value}×
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="animation-lab__scrubber">
          <div>
            <span>0 ms</span>
            <strong>{Math.round(time)} ms</strong>
            <span>{Math.round(DURATION)} ms</span>
          </div>

          <input
            type="range"
            min="0"
            max={DURATION}
            step="2"
            value={time}
            onChange={e => {
              setPlaying(false);
              setTime(Number(e.target.value));
            }}
          />
        </div>
      </section>
    </main>
  );
}
