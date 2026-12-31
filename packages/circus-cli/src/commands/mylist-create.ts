import type { MyListCreate } from '@utrad-ical/circus-api-schema';
import { listTypes } from '../utils/myLists.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction =
  ({ getFetch }) =>
  async (type: keyof typeof listTypes, name: string) => {
    const response = await getFetch()('mylists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        resourceType: listTypes[type],
        public: false
      } satisfies MyListCreate)
    });
    const { myListId } = (await response.json()) as { myListId: string };
    console.log(myListId);
  };

export default action;
