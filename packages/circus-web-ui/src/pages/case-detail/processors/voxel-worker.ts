import {
  processVoxels,
  type VoxelJob,
  type VoxelResponse
} from './processVoxels.ts';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = (event: MessageEvent<VoxelJob>) => {
  try {
    const results = processVoxels(event.data);
    ctx.postMessage(
      { results } satisfies VoxelResponse,
      results.flatMap(({ mask }) => (mask ? [mask.data] : []))
    );
  } catch (error) {
    ctx.postMessage({
      error: error instanceof Error ? error.message : String(error)
    } satisfies VoxelResponse);
  } finally {
    ctx.close();
  }
};
