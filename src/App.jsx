import AnimationLab from "./experiments/AnimationLab";
import { useState } from "react";
import HeartCanvas from "./components/HeartCanvas";
import BeatAnalyzer from "./ecg/BeatAnalyzer";
import AnimationBuilder from "./ecg/AnimationBuilder";
import ECGViewer from "./ecg/ECGViewer";
import "./App.css";

function ECGComparisonWorkspace() {
  const [ecgScroll, setEcgScroll] = useState(0);

  return (
    <div className="app">
      <div className="dashboard">
        <div className="left-column">
          <div className="heart-comparison-view">
            <div className="comparison-heart-title">
              ECG Comparison
            </div>
            <div className="comparison-heart-placeholder">
              Select and compare ECG recordings across all 12 leads.
            </div>
          </div>
        </div>

        <div className="ecg-scroll-control">
          <input
            type="range"
            min="0"
            max="1000"
            step="1"
            value={Math.round(ecgScroll * 1000)}
            onChange={(event) =>
              setEcgScroll(Number(event.target.value) / 1000)
            }
            aria-label="Scroll all ECG recordings"
          />
        </div>

        <div className="right-column">
          <ECGViewer
            scrollPosition={ecgScroll}
            onScrollPositionChange={setEcgScroll}
          />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [workspace, setWorkspace] = useState("analyzer");

  const tabs = [
    { id: "analyzer", label: "Beat Analyzer" },
    { id: "sequence", label: "Sequence Generator" },
    { id: "animation", label: "Animation Builder" },
    { id: "comparison", label: "ECG Comparison" },
    { id: "animationLab", label: "Animation Lab" },
  ];

  return (
    <main className="app app-workspaces">
      <header className="workspace-header">
        <div>
          <h1>Cardiac Education Studio</h1>
          <p>Private authoring environment</p>
        </div>

        <nav
          className="workspace-tabs"
          aria-label="Internal workspaces"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={workspace === tab.id ? "active" : ""}
              onClick={() => setWorkspace(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="workspace-content">
        {workspace === "analyzer" && <BeatAnalyzer />}
        {workspace === "sequence" && <HeartCanvas />}
        {workspace === "animation" && <AnimationBuilder />}
        {workspace === "comparison" && <ECGComparisonWorkspace />}
        {workspace === "animationLab" && <AnimationLab />}
      </div>
    </main>
  );
}
