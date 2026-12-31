import { storedTagName, caseTags } from './caseTag.ts';
import { myListIds } from './myList.ts';
import { z } from 'zod';
import { dateField } from './formats.ts';
import { patientInfo } from './patientInfo.ts';
import { revision } from './revision.ts';
import { seriesEntryWithAutoPvd } from './seriesEntryWithAutoPvd.ts';

/** A case in the database */
export const clinicalCaseDoc = z
  .strictObject({
    caseId: z.string().describe('Randomly-generated case ID.'),
    projectId: z.string().describe('ID of the project that owns the case.'),
    tags: z
      .array(storedTagName)
      .describe(
        'Tag names assigned to the case, independent of its revisions.'
      ),
    latestRevision: revision.describe(
      'A copy of the last revision, used for searching.'
    ),
    revisions: z
      .array(revision)
      .min(1)
      .describe('All saved revisions, oldest first.'),
    domains: z
      .array(z.string())
      .describe('Domains used by the series across all revisions.'),
    createdAt: dateField().describe('When this record was created.'),
    updatedAt: dateField().describe('When this record was last updated.')
  })
  .describe('Represents a case.');

/** A case returned by `GET /cases/:caseId` */
export const caseDetail = clinicalCaseDoc.omit({ latestRevision: true });

/**
 * A case returned by the search endpoints, without the revisions,
 * and with the patient info of the first series if the user can see it.
 */
export const caseSearchResult = clinicalCaseDoc
  .omit({ revisions: true })
  .extend({ myListIds, patientInfo: patientInfo.optional() });

/** Creates a case */
export const clinicalCaseCreate = z.strictObject({
  projectId: z.string().describe('ID of the project that owns the case.'),
  series: z
    .array(seriesEntryWithAutoPvd)
    .min(1)
    .describe('Input series in order, all from the same domain.'),
  tags: caseTags.default([]).describe('Tag names defined by this project.')
});
