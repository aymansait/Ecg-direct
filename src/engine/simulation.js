
import { createTissueGrid } from "./tissue";
import { createSolver } from "./solver";

export function createSimulation(configuration = {}) {
  const grid = createTissueGrid(configuration);

  const solver = createSolver(grid);

  return {
    stimulate: solver.stimulate,
    step: solver.step,
    getTime: solver.getTime,
    getGrid: solver.getGrid
  };
}
 