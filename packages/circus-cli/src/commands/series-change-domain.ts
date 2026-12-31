import { patch } from '../utils/api.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction =
  ({ getFetch }) =>
  async (seriesUid: string, { to }: { to: string }) => {
    await patch(getFetch(), `series/${encodeURIComponent(seriesUid)}/domain`, {
      domain: to
    });
  };

export default action;
