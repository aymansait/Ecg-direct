
export const HEART_REGIONS = {
  SA: {
    name: "SA node",
    type: "pacemaker",
    position: [1, 2, 0]
  },
  RA: {
    name: "Right atrium",
    type: "atrial",
    position: [0, 1, 0]
  },
  LA: {
    name: "Left atrium",
    type: "atrial",
    position: [2, 1, 0]
  },
  AV: {
    name: "AV node",
    type: "avNode",
    position: [1, 0, 0]
  },
  HIS: {
    name: "Bundle of His",
    type: "purkinje",
    position: [1, -1, 0]
  },
  RBB: {
    name: "Right bundle branch",
    type: "purkinje",
    position: [0, -2, 0]
  },
  LBB: {
    name: "Left bundle branch",
    type: "purkinje",
    position: [2, -2, 0]
  },
  RV: {
    name: "Right ventricle",
    type: "ventricular",
    position: [0, -3, 0]
  },
  LV: {
    name: "Left ventricle",
    type: "ventricular",
    position: [2, -3, 0]
  }
};

export const CONDUCTION_PATHWAYS = [
  { from: "SA", to: "RA", delayMs: 25 },
  { from: "SA", to: "LA", delayMs: 40 },
  { from: "RA", to: "AV", delayMs: 30 },
  { from: "LA", to: "AV", delayMs: 25 },
  { from: "AV", to: "HIS", delayMs: 90 },
  { from: "HIS", to: "RBB", delayMs: 10 },
  { from: "HIS", to: "LBB", delayMs: 10 },
  { from: "RBB", to: "RV", delayMs: 15 },
  { from: "LBB", to: "LV", delayMs: 15 }
];

export function createHeartModel() {
  return {
    regions: structuredClone(HEART_REGIONS),
    pathways: structuredClone(CONDUCTION_PATHWAYS)
  };
}
