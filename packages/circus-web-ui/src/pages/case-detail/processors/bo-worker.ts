import { combineMasks } from './combineMasks.ts';
import type { MaskOperation } from './combineMasks.ts';

const ctx: DedicatedWorkerGlobalScope = self as any;

ctx.addEventListener('message', (event: MessageEvent<MaskOperation>) => {
  const result = combineMasks(event.data);
  ctx.postMessage(result, result ? [result.data] : []);
  ctx.close();
});
