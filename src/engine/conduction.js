
import {
  createHeartModel
} from "./anatomy";

export function generateSinusActivation(startTime = 0) {
  const heart = createHeartModel();

  const events = [];
  const visited = new Set();

  const queue = [
    { region: "SA", time: startTime }
  ];

  while (queue.length > 0) {
    queue.sort((a, b) => a.time - b.time);

    const current = queue.shift();

    if (visited.has(current.region)) continue;

    visited.add(current.region);

    events.push({
      region: current.region,
      time: current.time
    });

    const outgoing = heart.pathways.filter(
      pathway => pathway.from === current.region
    );

    for (const pathway of outgoing) {
      queue.push({
        region: pathway.to,
        time: current.time + pathway.delayMs
      });
    }
  }

  return events;
}
