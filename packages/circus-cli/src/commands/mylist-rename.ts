import { patch } from '../utils/api.ts';
import type { MyListPatch } from '@utrad-ical/circus-api-schema';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction =
  ({ getFetch }) =>
  async (id: string, name: string) => {
    await patch(getFetch(), 'mylists/' + encodeURIComponent(id), {
      name
    } satisfies MyListPatch);
    console.error('List renamed.');
  };

export default action;
