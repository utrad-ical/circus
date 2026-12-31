import type { PluginJobPatch } from '@utrad-ical/circus-api-schema';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (ids: string[], { kill = false }: { kill?: boolean }) => {
    const fetch = getFetch();
    for (const id of new Set(ids)) {
      try {
        await fetch('plugin-jobs/' + encodeURIComponent(id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'cancelled',
            kill
          } satisfies PluginJobPatch)
        });
        console.log(
          `${id}: ${kill ? 'Cancellation requested.' : 'Cancelled.'}`
        );
      } catch (error) {
        process.exitCode = 1;
        const status =
          error instanceof Error && 'status' in error && error.status;
        if (status === 409 && !kill)
          console.error(
            `${id}: Job has already started. Use --kill to terminate it.`
          );
        else if (status === 422)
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
