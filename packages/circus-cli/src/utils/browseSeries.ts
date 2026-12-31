import type { Series } from '@utrad-ical/circus-api-schema';
import { seriesSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import * as mr from 'multi-integer-range';
import { stripVTControlCharacters as plain } from 'node:util';
import type { Prompts } from '../commands/CommandAction.ts';
import type { AuthorizedFetch } from './createAuthorizedFetch.ts';
import { fit } from './createSpinner.ts';
import { getLists, type ListInfo } from './myLists.ts';
import { createSearch, formatDate } from './searchCommand.ts';

export const chooseSeriesList = async (
  fetch: AuthorizedFetch,
  prompts: Prompts,
  info?: ListInfo
) => {
  const lists = (await getLists(fetch, info)).filter(
    list => list.resourceType === 'series'
  );
  if (!lists.length) {
    (prompts.log ?? console.log)('No series lists.');
    return;
  }
  return prompts.select({
    message: 'My Lists:',
    choices: [
      ...lists.map(list => ({
        name: plain(list.name + (list.owner ? ' · ' + list.owner : '')),
        value: list.myListId
      })),
      { name: 'Back', value: '' }
    ]
  });
};

const describe = (s: Series) => {
  const patient = [s.patientInfo?.patientId, s.patientInfo?.patientName]
    .filter(Boolean)
    .join(' ');
  const count = mr.length(mr.parse(s.images));
  return plain(
    [
      formatDate(s.seriesDate) || '—',
      s.modality,
      fit(s.seriesDescription, 32),
      count + (count === 1 ? ' image' : ' images'),
      patient,
      s.seriesUid.length > 12 ? '…' + s.seriesUid.slice(-12) : s.seriesUid
    ]
      .filter(Boolean)
      .join('  ')
  );
};

const pageSize = 10;

export const browseSeries = async (
  fetch: AuthorizedFetch,
  prompts: Prompts,
  { mylist, studyUid }: { mylist?: string; studyUid?: string }
): Promise<Series | undefined> => {
  let condition = studyUid ? 'studyUid:' + studyUid : '';
  let ask = !mylist && !studyUid;
  while (true) {
    if (ask) {
      condition = await prompts.input({
        message: 'Search series (empty for all):',
        default: condition || undefined,
        validate: text => {
          try {
            createSearch('series', seriesSearchFields, text, {});
            return true;
          } catch (err) {
            return err instanceof Error ? err.message : String(err);
          }
        }
      });
    }
    const search = createSearch<Series>(
      'series',
      seriesSearchFields,
      condition,
      {
        mylist,
        limit: pageSize,
        stable: true
      }
    );
    let page = 1;
    while (true) {
      const { items, totalItems } = await search(fetch, page);
      const offset = (page - 1) * pageSize;
      const choices = items.map(s => ({
        name: describe(s),
        value: s.seriesUid
      }));
      if (offset + items.length < totalItems)
        choices.push({ name: 'Next page', value: 'next' });
      if (page > 1) choices.push({ name: 'Previous page', value: 'previous' });
      if (!studyUid) choices.push({ name: 'Change search', value: 'change' });
      choices.push({ name: 'Back', value: 'back' });
      const choice = await prompts.select({
        message: items.length
          ? `Select a series (${offset + 1}–${offset + items.length} of ${totalItems}):`
          : 'No matching series.',
        choices,
        pageSize: choices.length,
        loop: false
      });
      if (choice === 'next') page++;
      else if (choice === 'previous') page--;
      else if (choice === 'change') {
        ask = true;
        break;
      } else return items.find(item => item.seriesUid === choice);
    }
  }
};
