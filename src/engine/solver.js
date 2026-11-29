
export function getCellState(cell, time) {
  if (cell.lastActivationAt === null) return "resting";

  if (
    time < cell.lastActivationAt +
    cell.properties.activationDuration
  ) {
    return "active";
  }

  if (time < cell.refractoryUntil) return "refractory";

  return "resting";
}

export function createSolver(grid) {
  let time = 0;
  let events = [];

  const cellMap = new Map(
    grid.cells.map(cell => [cell.id, cell])
  );

  function getNeighbours(cell) {
    const positions = [
      [cell.x + 1, cell.y, cell.z],
      [cell.x - 1, cell.y, cell.z],
      [cell.x, cell.y + 1, cell.z],
      [cell.x, cell.y - 1, cell.z],
      [cell.x, cell.y, cell.z + 1],
      [cell.x, cell.y, cell.z - 1]
    ];

    return positions
      .map(([x, y, z]) => cellMap.get(`${x}_${y}_${z}`))
      .filter(Boolean);
  }

  function activate(cell) {
    if (getCellState(cell, time) !== "resting") return;

    cell.lastActivationAt = time;
    cell.refractoryUntil =
      time + cell.properties.refractoryPeriod;

    for (const neighbour of getNeighbours(cell)) {
      const velocity = Math.min(
        cell.properties.conductionVelocity,
        neighbour.properties.conductionVelocity
      );

      const travelTime = Math.max(
        1,
        Math.ceil(grid.spacingMm / velocity)
      );

      events.push({
        cellId: neighbour.id,
        arrivalTime: time + travelTime
      });
    }
  }

  function stimulate(cellId) {
    const cell = cellMap.get(cellId);
    if (cell) activate(cell);
  }

  function step() {
    time += 1;

    const arriving = events.filter(
      event => event.arrivalTime <= time
    );

    events = events.filter(
      event => event.arrivalTime > time
    );

    for (const event of arriving) {
      const cell = cellMap.get(event.cellId);
      if (cell) activate(cell);
    }

    return {
      time,
      cells: grid.cells.map(cell => ({
        id: cell.id,
        state: getCellState(cell, time)
      }))
    };
  }

  return {
    stimulate,
    step,
    getTime: () => time,
    getGrid: () => grid
  };
}
