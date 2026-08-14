export const reorderWithinSubset = (fullIds: string[], newVisibleOrder: string[]): string[] => {
  const visible = new Set(newVisibleOrder);
  const queue = [...newVisibleOrder];

  return fullIds.map(id => (visible.has(id) ? (queue.shift() ?? id) : id));
};

export type Positions = Record<string, number>;

export const indexById = (ids: string[]): Positions => Object.fromEntries(ids.map((id, index) => [id, index]));

export const swapPositions = (positions: Positions, id: string, targetIndex: number): Positions => {
  "worklet";
  const currentIndex = positions[id];
  if (currentIndex === undefined || currentIndex === targetIndex) return positions;

  const displacedId = Object.keys(positions).find(otherId => positions[otherId] === targetIndex);
  const next = { ...positions, [id]: targetIndex };
  if (displacedId !== undefined) next[displacedId] = currentIndex;
  return next;
};

export const positionsToOrderedIds = (positions: Positions): string[] => {
  "worklet";
  return Object.entries(positions)
    .sort(([, a], [, b]) => a - b)
    .map(([id]) => id);
};
