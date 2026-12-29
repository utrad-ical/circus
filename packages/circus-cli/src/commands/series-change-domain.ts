import type { CommandAction } from './CommandAction.ts';

const action: CommandAction =
  ({ getFetch }) =>
  async (seriesUid: string, { to }: { to: string }) => {
    const fetch = getFetch();
    await fetch(`series/${encodeURIComponent(seriesUid)}/domain`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: to })
    });
  };

export default action;
