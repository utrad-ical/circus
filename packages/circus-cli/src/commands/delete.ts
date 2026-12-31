import type { CaseDetail, Series } from '@utrad-ical/circus-api-schema';
import { validateSeriesUid } from '../utils/seriesSelector.ts';
import type { CommandAction } from './CommandAction.ts';
import { printCaseSummary } from './case-show.ts';
import { printSeriesSummary } from './series-show.ts';

const action =
  (resource: 'case' | 'series'): CommandAction =>
  ({ getFetch, prompts, isInputTTY }) =>
  async (id: string, { yes, force }: { yes?: boolean; force?: boolean }) => {
    const isSeries = resource === 'series';
    if (isSeries) validateSeriesUid(id);
    if (!yes && !isInputTTY)
      throw new Error('Use --yes to confirm deletion in non-interactive mode.');

    const fetch = getFetch();
    const path = (isSeries ? 'series/' : 'cases/') + encodeURIComponent(id);
    if (!yes) {
      const res = await fetch(path);
      if (isSeries) printSeriesSummary((await res.json()) as Series);
      else printCaseSummary((await res.json()) as CaseDetail);
      const target = isSeries
        ? 'this series and all its DICOM images'
        : 'this case and all its revisions';
      const confirmed = await prompts.confirm({
        message: force
          ? `Permanently delete ${target} and remove the ${resource} from all users' My Lists?`
          : `Permanently delete ${target}?`,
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
        error.body.includes(`This ${resource} is in someone's my list.`)
      )
        throw new Error(
          `This ${resource} is in a My List. Use --force to delete it and remove it from all users' My Lists.`
        );
      throw error;
    }
    console.log(isSeries ? 'Series deleted.' : 'Case deleted.');
  };

export default action;
