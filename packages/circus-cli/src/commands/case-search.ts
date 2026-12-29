import type { CaseSearchItem } from '@utrad-ical/circus-api-schema';
import { caseSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import { formatDate, searchAction } from '../utils/searchCommand.ts';

export default searchAction<CaseSearchItem>(
  'cases',
  caseSearchFields,
  c => c.caseId,
  c => ({
    'case ID': c.caseId,
    project: c.projectId,
    ...(c.patientInfo && {
      'patient ID': c.patientInfo.patientId,
      'patient name': c.patientInfo.patientName
    }),
    status: c.latestRevision.status ?? '',
    tags: c.tags.join(', '),
    updated: formatDate(c.updatedAt)
  })
);
