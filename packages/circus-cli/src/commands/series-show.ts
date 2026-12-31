import type { Series } from '@utrad-ical/circus-api-schema';
import * as mr from 'multi-integer-range';
import { stripVTControlCharacters as plain } from 'node:util';
import { date, summaryPrinter, showSummary } from '../utils/show.ts';

const formatValue = (value: unknown): string => {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) return value.map(formatValue).join(', ');
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
};

export const printSeriesSummary = (
  series: Series,
  stream: NodeJS.WriteStream = process.stdout
) => {
  const { log, style, field } = summaryPrinter(stream);
  const {
    seriesUid,
    studyUid,
    modality,
    seriesDescription,
    patientInfo,
    images
  } = series;
  const title =
    [modality, seriesDescription].filter(Boolean).join('  ') || 'Series';
  log(style('bold', '\n' + plain(title)) + '\n');
  field('Series UID', seriesUid);
  field('Study UID', studyUid);
  field('Domain', series.domain);
  if (patientInfo?.patientId) field('Patient ID', patientInfo.patientId);
  if (patientInfo?.patientName) field('Patient name', patientInfo.patientName);
  field('Series date', date(series.seriesDate));
  field('Image size', `${series.width} × ${series.height}`);
  field('Images', String(mr.length(mr.parse(images))));
  field('Image numbers', images);
  if (series.bodyPart) field('Body part', series.bodyPart);
  if (series.stationName) field('Station', series.stationName);
  if (series.manufacturer) field('Manufacturer', series.manufacturer);
  if (series.modelName) field('Model', series.modelName);
  field('Imported', date(series.createdAt));
  field('Updated', date(series.updatedAt));
};

export default showSummary<Series>('series', series => {
  printSeriesSummary(series);
  const entries = Object.entries(series.parameters);
  if (entries.length) {
    const { log, style, field } = summaryPrinter();
    log(style('bold', `\nParameters (${entries.length})`));
    const width = Math.max(...entries.map(([name]) => name.length)) + 2;
    for (const [name, value] of entries) field(name, formatValue(value), width);
  }
});
