import type { CaseDetail } from '@utrad-ical/circus-api-schema';
import { stripVTControlCharacters as plain } from 'node:util';
import {
  date,
  summaryPrinter,
  imageRange,
  showSummary
} from '../utils/show.ts';

export const printCaseSummary = (
  item: CaseDetail,
  stream: NodeJS.WriteStream = process.stdout
) => {
  const { log, style, field } = summaryPrinter(stream);
  const { caseId, projectId, domains, tags, revisions } = item;
  const latest = revisions.at(-1)!;
  log(style('bold', '\nCase ' + plain(caseId)) + '\n');
  field('Project ID', projectId);
  field('Domains', domains.join(', '));
  field('Tags', tags.join(', '));
  field('Created', date(item.createdAt));
  field('Updated', date(item.updatedAt));

  log(style('bold', `\nLatest revision #${revisions.length - 1}`));
  field('Saved', date(latest.date));
  field('Saved by', latest.creator);
  if (latest.status) field('Status', latest.status);
  if (latest.description) field('Message', latest.description);
  field('Attributes', String(Object.keys(latest.attributes).length));

  log(style('bold', '\nInput series'));
  for (const [index, input] of latest.series.entries()) {
    const n = input.labels.length;
    const images = imageRange(input.partialVolumeDescriptor);
    log(
      style('cyan', `  #${index}  `) +
        `Images ${images}  ·  ${n} ${n === 1 ? 'label' : 'labels'}`
    );
    log(style('gray', '      ' + plain(input.seriesUid)));
  }
};

export default showSummary('cases', printCaseSummary);
