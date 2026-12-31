import type { CaseDetail } from '@utrad-ical/circus-api-schema';
import type { CommandAction } from './CommandAction.ts';
import { printCaseSummary } from './case-show.ts';

const action: CommandAction =
  ({ getFetch, prompts, isInputTTY }) =>
  async (id: string, { yes, force }: { yes?: boolean; force?: boolean }) => {
    if (!yes && !isInputTTY)
      throw new Error('Use --yes to confirm deletion in non-interactive mode.');

    const fetch = getFetch();
    const path = 'cases/' + encodeURIComponent(id);
    if (!yes) {
      const res = await fetch(path);
      printCaseSummary((await res.json()) as CaseDetail);
      const confirmed = await prompts.confirm({
        message: force
          ? "Permanently delete this case and all revisions and remove it from all users' My Lists?"
          : 'Permanently delete this case and all its revisions?',
        default: false
      });
      if (!confirmed) return;
    }

    try {
      await fetch(path + (force ? '?force=1' : ''), { method: 'DELETE' });
    } catch (error) {
      if (
        !force &&
        error instanceof Error &&
        'status' in error &&
        error.status === 403 &&
        'body' in error &&
        typeof error.body === 'string' &&
        error.body.includes("This case is in someone's my list.")
      )
        throw new Error(
          "This case is in a My List. Use --force to delete it and remove it from all users' My Lists."
        );
      throw error;
    }
    console.log('Case deleted.');
  };

export default action;
