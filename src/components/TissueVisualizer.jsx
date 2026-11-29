
import { useEffect, useState } from "react";
import { createSimulation } from "../engine/simulation";
import { getCellState } from "../engine/solver";
import "./TissueVisualizer.css";

export default function TissueVisualizer() {
  const [simulation, setSimulation] = useState(() =>
    createSimulation({
      width: 8,
      height: 8,
      depth: 3,
      spacingMm: 1
    })
  );

  const [time, setTime] = useState(0);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(100);

  const grid = simulation.getGrid();

  useEffect(() => {
    if (!running) return;

    const timer = setInterval(() => {
      simulation.step();
      setTime(simulation.getTime());
    }, speed);

    return () => clearInterval(timer);
  }, [running, speed, simulation]);

  function stimulate(id) {
    simulation.stimulate(id);
    setTime(simulation.getTime());
  }

  function advance() {
    simulation.step();
    setTime(simulation.getTime());
  }

  function reset() {
    setRunning(false);
    setTime(0);

    setSimulation(
      createSimulation({
        width: 8,
        height: 8,
        depth: 3,
        spacingMm: 1
      })
    );
  }

  return (
    <main className="visualizer">

      <header className="visual-header">
        <div>
          <h1>Cardiac Tissue Simulator</h1>
          <p>3D electrical propagation · Prototype 02</p>
        </div>

        <div className="simulation-clock">
          <span>SIMULATION TIME</span>
          <strong>{time} ms</strong>
        </div>
      </header>

      <section className="visual-panel">
        <h2>Three-dimensional tissue grid</h2>
        <p>Click any resting cube to initiate an impulse.</p>

        <div className="layers-container">
          {Array.from(
            { length: grid.depth },
            (_, z) => (
              <div className="layer" key={z}>
                <div className="layer-title">
                  Tissue layer {z + 1}
                </div>

                <div className="tissue-grid">
                  {grid.cells
                    .filter(cell => cell.z === z)
                    .map(cell => {
                      const state = getCellState(cell, time);

                      return (
                        <button
                          key={cell.id}
                          className={`tissue-cell ${state}`}
                          onClick={() => stimulate(cell.id)}
                          title={`${cell.id} — ${state}`}
                        />
                      );
                    })}
                </div>
              </div>
            )
          )}
        </div>

        <div className="legend">
          <span><i className="resting" /> Resting</span>
          <span><i className="active" /> Active</span>
          <span><i className="refractory" /> Refractory</span>
        </div>
      </section>

      <section className="controls-panel">
        <h2>Simulation controls</h2>

        <div className="control-buttons">
          <button onClick={() => setRunning(!running)}>
            {running ? "Pause" : "Run"}
          </button>

          <button onClick={advance}>
            Advance 1 ms
          </button>

          <button onClick={reset}>
            Reset
          </button>
        </div>

        <label>
          Animation speed: {speed} ms per simulation step
        </label>

        <input
          type="range"
          min="20"
          max="500"
          step="20"
          value={speed}
          onChange={e => setSpeed(Number(e.target.value))}
        />
      </section>

      <footer>
        Educational prototype · Simplified propagation model
      </footer>

    </main>
  );
}
