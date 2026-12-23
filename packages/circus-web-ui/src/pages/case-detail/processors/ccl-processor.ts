import type { LabelingResults3D } from '@utrad-ical/circus-rs';

export interface CclOptions {
  maxOutputComponents: number;
  neighbors: 6 | 26;
  bufferSize: number;
}

const componentName = (index: number) => {
  if (index === 0) return 'largest CC';
  const suffix = index === 1 ? 'nd' : index === 2 ? 'rd' : 'th';
  return `${index + 1}${suffix} largest CC`;
};

/**
 * Rank components by volume. Label zero is background. Consume the CCL
 * result and remap its voxels once, grouping any excess components.
 */
export const rankComponents = (
  { labelMap, labels }: LabelingResults3D,
  limit: number
) => {
  const ranked = labels.slice(1).map((label, i) => ({ ...label, id: i + 1 }));
  ranked.sort((a, b) => b.volume - a.volume);
  const ids = new Uint16Array(labels.length);
  ranked.forEach(({ id }, i) => {
    ids[id] = Math.min(i + 1, limit + 1);
  });
  for (let i = 0; i < labelMap.length; i++) labelMap[i] = ids[labelMap[i]];

  // A single excess component still has its own ordinal name.
  const groups = ranked.slice(0, limit + 1).map(({ min, max }, i) => ({
    min,
    max,
    name: componentName(i)
  }));
  if (ranked.length > limit + 1) {
    const rest = groups[limit];
    rest.name = `remaining (${ranked.length - limit}) CCs`;
    for (const { min, max } of ranked.slice(limit + 1)) {
      for (let axis = 0; axis < 3; axis++) {
        rest.min[axis] = Math.min(rest.min[axis], min[axis]);
        rest.max[axis] = Math.max(rest.max[axis], max[axis]);
      }
    }
  }
  return groups;
};
