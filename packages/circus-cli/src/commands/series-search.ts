import type { Series } from '@utrad-ical/circus-api-schema';
import { seriesSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import { formatDate, searchAction } from '../utils/searchCommand.ts';

export default searchAction<Series>(
  'series',
  seriesSearchFields,
  s => s.seriesUid,
  s => ({
    'series UID': s.seriesUid,
    modality: s.modality,
    'series date': formatDate(s.seriesDate),
    description: s.seriesDescription,
    ...(s.patientInfo && {
      'patient ID': s.patientInfo.patientId,
      'patient name': s.patientInfo.patientName
    }),
    imported: formatDate(s.createdAt)
  })
);
