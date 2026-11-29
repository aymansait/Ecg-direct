
export function createSelection() {
  const selected = new Set();

  return {
    add(cellId) {
      selected.add(cellId);
    },

    remove(cellId) {
      selected.delete(cellId);
    },

    toggle(cellId) {
      if (selected.has(cellId)) {
        selected.delete(cellId);
      } else {
        selected.add(cellId);
      }
    },

    addMany(cellIds) {
      cellIds.forEach((id) => selected.add(id));
    },

    removeMany(cellIds) {
      cellIds.forEach((id) => selected.delete(id));
    },

    clear() {
      selected.clear();
    },

    has(cellId) {
      return selected.has(cellId);
    },

    getCount() {
      return selected.size;
    },

    getIds() {
      return [...selected];
    },

    isEmpty() {
      return selected.size === 0;
    },
  };
}
