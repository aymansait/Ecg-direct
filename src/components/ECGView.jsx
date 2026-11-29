
import "./ECGView.css";

const WAVEFORM = `
M 0 90
L 42 90
Q 53 90 62 82
Q 75 69 90 90
L 220 90
L 232 98
L 247 22
L 263 102
L 276 90
L 400 90
Q 430 90 450 72
Q 470 55 495 90
L 600 90
`;

export default function ECGView({ time }) {
  const progress = Math.min(time / 800, 1);

  return (
    <section className="ecg-panel">
      <h2>ECG · Lead V6</h2>

      <div className="ecg-screen">
        <svg
          viewBox="0 0 600 180"
          preserveAspectRatio="none"
          className="ecg-svg"
        >
          <defs>
            <pattern
              id="smallGrid"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M6 0H0V6"
                fill="none"
                stroke="#34443e"
                strokeWidth="0.5"
              />
            </pattern>

            <pattern
              id="largeGrid"
              width="30"
              height="30"
              patternUnits="userSpaceOnUse"
            >
              <rect
                width="30"
                height="30"
                fill="url(#smallGrid)"
              />
              <path
                d="M30 0H0V30"
                fill="none"
                stroke="#53665b"
                strokeWidth="0.8"
              />
            </pattern>
          </defs>

          <rect width="600" height="180" fill="#101b18" />
          <rect width="600" height="180" fill="url(#largeGrid)" />

          <path
            d={WAVEFORM}
            pathLength="100"
            fill="none"
            stroke="#54e89a"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="100"
            strokeDashoffset={100 - progress * 100}
          />
        </svg>
      </div>

      <div className="ecg-labels">
        <span>P wave</span>
        <span>Q</span>
        <span>R</span>
        <span>S</span>
        <span>ST</span>
        <span>T wave</span>
      </div>
    </section>
  );
}
