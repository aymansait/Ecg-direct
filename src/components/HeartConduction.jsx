

import { useEffect, useState } from "react";
import { generateSinusActivation } from "../engine/conduction";
import { HEART_REGIONS } from "../engine/anatomy";
import "./HeartConduction.css";

export default function HeartConduction() {
  const [time, setTime] = useState(0);
  const [running, setRunning] = useState(false);

  const events = generateSinusActivation();

  useEffect(() => {
    if (!running) return;

    const timer = setInterval(() => {
      setTime(t => t >= 350 ? 0 : t + 1);
    }, 30);

    return () => clearInterval(timer);
  }, [running]);

  function reset() {
    setRunning(false);
    setTime(0);
  }

  function getState(id) {
    const event = events.find(e => e.region === id);

    if (!event || time < event.time) return "resting";

    if (time < event.time + 20) return "active";

    return "refractory";
  }

  return (
    <main className="heart-demo">
      <header>
        <h1>Cardiac Conduction Simulator</h1>
        <p>Normal sinus activation · Educational prototype</p>
      </header>

      <div className="heart-map">
        {Object.entries(HEART_REGIONS).map(([id, region]) => (
          <div
            key={id}
            className={`heart-region ${getState(id)}`}
            style={{
              left: `${(region.position[0] + 0.5) * 30}%`,
              top: `${(2 - region.position[1]) * 13 + 5}%`
            }}
          >
            <strong>{id}</strong>
            <small>{region.name}</small>
          </div>
        ))}
      </div>

      <section className="heart-controls">
        <h2>Simulation time: {time} ms</h2>

        <input
          type="range"
          min="0"
          max="350"
          value={time}
          onChange={e => {
            setRunning(false);
            setTime(Number(e.target.value));
          }}
        />

        <div>
          <button onClick={() => setRunning(!running)}>
            {running ? "Pause" : "Play"}
          </button>

          <button onClick={reset}>Reset</button>
        </div>
      </section>

      <div className="heart-legend">
        <span>● Resting</span>
        <span>● Activated</span>
        <span>● Refractory</span>
      </div>
    </main>
  );
}
