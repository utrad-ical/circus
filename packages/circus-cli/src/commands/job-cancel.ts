import { patch } from '../utils/api.ts';
import { ApiError } from '../utils/createAuthorizedFetch.ts';
import type { PluginJobPatch } from '@utrad-ical/circus-api-schema';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (ids: string[], { kill = false }: { kill?: boolean }) => {
    const fetch = getFetch();
    for (const id of new Set(ids)) {
      try {
        await patch(fetch, 'plugin-jobs/' + encodeURIComponent(id), {
          status: 'cancelled',
          kill
        } satisfies PluginJobPatch);
        console.error(
          `${id}: ${kill ? 'Cancellation requested.' : 'Cancelled.'}`
        );
      } catch (error) {
        process.exitCode = 1;
        if (
          error instanceof ApiError &&
          error.code === 'JOB_ALREADY_STARTED' &&
          !kill
        )
          console.error(
            `${id}: Job has already started. Use --kill to terminate it.`
          );
        else if (error instanceof ApiError && error.status === 422)
          console.error(`${id}: Job cannot be cancelled in its current state.`);
        else
          console.error(
            `${id}: ${error instanceof Error ? error.message : String(error)}`
          );
      }
    }
  };
};

export default action;
