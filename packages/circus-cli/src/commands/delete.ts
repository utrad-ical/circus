import { getJson, remove } from '../utils/api.ts';
import { ApiError } from '../utils/createAuthorizedFetch.ts';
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
      if (isSeries)
        printSeriesSummary(await getJson<Series>(fetch, path), process.stderr);
      else
        printCaseSummary(
          await getJson<CaseDetail>(fetch, path),
          process.stderr
        );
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
      await remove(fetch, path + (force ? '?force=1' : ''));
    } catch (error) {
      if (!force && error instanceof ApiError && error.code === 'IN_MY_LIST')
        throw new Error(
          `This ${resource} is in a My List. Use --force to delete it and remove it from all users' My Lists.`
        );
      throw error;
    }
    console.error(isSeries ? 'Series deleted.' : 'Case deleted.');
  };

export default action;
