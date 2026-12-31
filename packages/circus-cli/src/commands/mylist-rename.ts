import type { MyListPatch } from '@utrad-ical/circus-api-schema';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction =
  ({ getFetch }) =>
  async (id: string, name: string) => {
    await getFetch()('mylists/' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name } satisfies MyListPatch)
    });
    console.log('List renamed.');
  };

export default action;
