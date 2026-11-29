
const SEQUENCE_SCHEMA_VERSION = 1;

export function createStage(order) {
  return {
    id: `stage-${order}`,
    name: `Stage ${order}`,
    order,
    referenceCells: [],
  };
}

export function createSequence(name = "Untitled Sequence") {
  return {
    schemaVersion: SEQUENCE_SCHEMA_VERSION,
    id: `sequence-${Date.now()}`,
    name,
    anatomy: {
      id: "cardiac-model-assets-heart",
      width: 752,
      height: 760,
    },
    stages: [createStage(1)],
  };
}

export function addStage(sequence) {
  const order = sequence.stages.length + 1;

  return {
    ...sequence,
    stages: [...sequence.stages, createStage(order)],
  };
}

export function renameStage(sequence, stageId, name) {
  const cleanName = name.trim();
  if (!cleanName) return sequence;

  return {
    ...sequence,
    stages: sequence.stages.map((stage) =>
      stage.id === stageId
        ? { ...stage, name: cleanName }
        : stage
    ),
  };
}

export function deleteStage(sequence, stageId) {
  const stages = sequence.stages
    .filter((stage) => stage.id !== stageId)
    .map((stage, index) => ({
      ...stage,
      order: index + 1,
    }));

  return { ...sequence, stages };
}

export function assignCellsToStage(sequence, stageId, cells) {
  const stageExists = sequence.stages.some(
    (stage) => stage.id === stageId
  );

  if (!stageExists) return sequence;

  const additions = cells
    .filter(
      (cell) =>
        cell &&
        cell.id &&
        Number.isFinite(cell.x) &&
        Number.isFinite(cell.y)
    )
    .map((cell) => ({
      cellId: cell.id,
      region: cell.region,
      x: cell.x,
      y: cell.y,
    }));

  return {
    ...sequence,
    stages: sequence.stages.map((stage) => {
      if (stage.id !== stageId) return stage;

      const existingIds = new Set(
        stage.referenceCells.map((item) => item.cellId)
      );

      return {
        ...stage,
        referenceCells: [
          ...stage.referenceCells,
          ...additions.filter(
            (item) => !existingIds.has(item.cellId)
          ),
        ],
      };
    }),
  };
}

export function removeCellsFromStage(sequence, stageId, cellIds) {
  const ids = new Set(cellIds);

  return {
    ...sequence,
    stages: sequence.stages.map((stage) =>
      stage.id === stageId
        ? {
            ...stage,
            referenceCells: stage.referenceCells.filter(
              (reference) => !ids.has(reference.cellId)
            ),
          }
        : stage
    ),
  };
}

export function moveStage(sequence, stageId, direction) {
  const stages = [...sequence.stages];
  const index = stages.findIndex(
    (stage) => stage.id === stageId
  );
  const targetIndex = index + direction;

  if (
    index < 0 ||
    targetIndex < 0 ||
    targetIndex >= stages.length
  ) {
    return sequence;
  }

  [stages[index], stages[targetIndex]] = [
    stages[targetIndex],
    stages[index],
  ];

  return {
    ...sequence,
    stages: stages.map((stage, index) => ({
      ...stage,
      order: index + 1,
    })),
  };
}

export function getStageCellCount(stage) {
  return stage.referenceCells.length;
}

export function getSequenceCellCount(sequence) {
  const ids = new Set();

  sequence.stages.forEach((stage) => {
    stage.referenceCells.forEach((reference) => {
      ids.add(reference.cellId);
    });
  });

  return ids.size;
}

export function exportSequence(sequence) {
  return JSON.stringify(sequence, null, 2);
}

export function importSequence(jsonText) {
  let parsed;

  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Invalid JSON file.");
  }

  if (
    !parsed ||
    parsed.schemaVersion !== SEQUENCE_SCHEMA_VERSION ||
    !Array.isArray(parsed.stages)
  ) {
    throw new Error("Unsupported or invalid sequence format.");
  }

  if (parsed.stages.length === 0) {
    throw new Error("The sequence must contain at least one stage.");
  }

  const stageIds = new Set();

  for (const stage of parsed.stages) {
    if (
      !stage.id ||
      !stage.name ||
      !Array.isArray(stage.referenceCells) ||
      stageIds.has(stage.id)
    ) {
      throw new Error("Invalid stage data.");
    }

    stageIds.add(stage.id);

    const cellIdsInStage = new Set();

    for (const reference of stage.referenceCells) {
      if (
        !reference.cellId ||
        !reference.region ||
        !Number.isFinite(reference.x) ||
        !Number.isFinite(reference.y)
      ) {
        throw new Error("Invalid reference-cell data.");
      }

      if (cellIdsInStage.has(reference.cellId)) {
        throw new Error(
          `Duplicate cell ${reference.cellId} in stage ${stage.name}.`
        );
      }

      cellIdsInStage.add(reference.cellId);
    }
  }

  return {
    ...parsed,
    stages: parsed.stages.map((stage, index) => ({
      ...stage,
      order: index + 1,
    })),
  };
}
