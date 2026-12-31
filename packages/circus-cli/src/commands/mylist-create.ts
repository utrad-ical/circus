import { create } from '../utils/api.ts';
import {
  type MyListCreate,
  myListCreated
} from '@utrad-ical/circus-api-schema';
import { listTypes } from '../utils/myLists.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction =
  ({ getFetch }) =>
  async (type: keyof typeof listTypes, name: string) => {
    const { myListId } = await create(
      getFetch(),
      'mylists',
      {
        name,
        resourceType: listTypes[type],
        public: false
      } satisfies MyListCreate,
      myListCreated
    );
    console.log(myListId);
  };

export default action;
