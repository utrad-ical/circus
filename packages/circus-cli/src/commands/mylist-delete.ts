import { getJson, remove } from '../utils/api.ts';
import type { MyListWithItems } from '@utrad-ical/circus-api-schema';
import type { CommandAction } from './CommandAction.ts';
import { printListSummary } from './mylist-show.ts';

const action: CommandAction =
  ({ getFetch, prompts, isInputTTY }) =>
  async (id: string, { yes }: { yes?: boolean }) => {
    if (!yes && !isInputTTY)
      throw new Error('Use --yes to confirm deletion in non-interactive mode.');

    const fetch = getFetch();
    const path = 'mylists/' + encodeURIComponent(id);
    if (!yes) {
      printListSummary(
        await getJson<MyListWithItems>(fetch, path),
        process.stderr
      );
      const confirmed = await prompts.confirm({
        message: 'Delete this list? The items in it will remain in CIRCUS.',
        default: false
      });
      if (!confirmed) return;
    }

    await remove(fetch, path);
    console.error('List deleted.');
  };

export default action;
