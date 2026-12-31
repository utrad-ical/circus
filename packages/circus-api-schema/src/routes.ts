import { z } from 'zod';
import { dateField, num } from './formats.ts';
import { globalPrivilege } from './group.ts';
import { myListEditor } from './myListEditor.ts';
import { pluginDoc } from './plugin.ts';
import { pluginJobFeedback } from './pluginJobFeedback.ts';
import { pluginJobSeries } from './pluginJobSeries.ts';
import { preferences } from './preferences.ts';
import { myListIndicator, myListResourceType } from './myList.ts';
import { userMyList } from './userMyList.ts';

// Request and response schemas used by a single route.
// Objects without `additionalProperties: false` in the original
// JSON Schemas are kept loose.

const atLeastOneKey = (obj: object) => Object.keys(obj).length > 0;

export const maxBlobBytes = 20 * 1024 * 1024;

export const onetimeUrlCreate = z.strictObject({
  user: z.string().describe('Email address or login ID of the user to sign in.')
});

export const serverParams = z.record(z.string(), z.unknown());

const compressionFormat = z
  .enum(['tgz', 'zip'])
  .default('tgz')
  .describe('Archive format. The tgz option returns a gzipped tar archive.');

const progressId = z
  .string()
  .optional()
  .describe('ID returned by POST /progress for tracking this transfer.');

export const seriesImportQuery = z.strictObject({ progressId });

export const caseExportMhdQuery = z
  .strictObject({
    caseIds: z
      .string()
      .transform(s => s.split(','))
      .pipe(z.array(z.string().min(1)).min(1).max(100))
      .describe('Comma-separated list of up to 100 case IDs.'),
    revisionIndex: z
      .string()
      .regex(/^(0|[1-9][0-9]*)$/)
      .transform(Number)
      .optional()
      .describe(
        'Zero-based revision index for a single case. Omit for the latest revision.'
      ),
    fullOriginalVolume: z
      .literal('1')
      .transform(() => true)
      .optional()
      .describe(
        'Include all original images. Label coordinates still refer to the image range in the case.'
      ),
    labelPackType: z
      .enum(['isolated', 'combined'])
      .default('isolated')
      .describe(
        'Export one mask volume per voxel label or combine them by series.'
      ),
    mhdLineEnding: z
      .enum(['lf', 'crlf'])
      .default('lf')
      .describe('Line endings in the MHD headers.'),
    compressionFormat,
    progressId
  })
  .refine(q => q.revisionIndex === undefined || q.caseIds.length === 1, {
    message: 'revisionIndex requires exactly one case ID.',
    path: ['revisionIndex']
  });

const caseTag = z.string().max(32);

export const caseCreated = z.strictObject({
  caseId: z.string().describe('ID of the newly created case.')
});

export const progressCreated = z.strictObject({
  progressId: z
    .string()
    .describe(
      'ID used to subscribe to progress events and track one operation.'
    )
});

export const globalPrivileges = z.array(
  z.strictObject({ privilege: globalPrivilege, caption: z.string() })
);

export const caseTags = z
  .array(caseTag)
  .describe('New set of tag names. An empty array clears all tags.');

export const caseTagsPatch = z
  .strictObject({
    operation: z
      .enum(['add', 'remove', 'set'])
      .describe('Add tags, remove tags or replace the entire set.'),
    tags: z
      .array(caseTag)
      .max(10)
      .describe('Tag names. Only the set operation accepts an empty list.'),
    caseIds: z
      .array(z.string())
      .min(1)
      .max(1000)
      .describe('IDs of cases to update.')
  })
  .refine(
    p => p.operation === 'set' || p.tags.length > 0,
    'You must specify at least one tag.'
  );

export const myLists = z.array(userMyList);

export const myListMemberships = z.array(userMyList.shape.myListId);

export const myListCreate = z.strictObject({
  indicator: myListIndicator.optional(),
  name: z.string().min(1).max(64).describe('List name.'),
  resourceType: myListResourceType,
  public: z
    .boolean()
    .describe('Allow all signed-in users to see the IDs in this list.')
});

export const myListCreated = z.strictObject({
  myListId: z.string().describe('ID of the newly created list.')
});

export const myListPatch = z
  .strictObject({
    name: z.string().min(1).max(64).optional().describe('New list name.'),
    public: z
      .boolean()
      .optional()
      .describe('Allow all signed-in users to see the IDs in this list.'),
    indicator: myListIndicator.optional(),
    editors: z
      .array(myListEditor)
      .optional()
      .describe(
        'Replacement list of users and groups allowed to edit the items.'
      )
  })
  .refine(atLeastOneKey, 'At least one property is required');

export const myListItemsPatch = z.strictObject({
  operation: z
    .enum(['add', 'remove'])
    .describe('Add items to the list or remove them from it.'),
  resourceIds: z
    .array(z.string())
    .min(1)
    .max(1000)
    .describe('Series UIDs, case IDs or job IDs matching the list type.')
});

export const myListItemsPatched = z.strictObject({
  changedCount: z.int().describe('Number of items actually added or removed.')
});

/** A my list with the IDs of its items */
export const myListWithItems = userMyList.extend({
  resourceIds: z
    .array(z.string())
    .describe('Series UIDs, case IDs or job IDs in this list.')
});

export const pluginJobCreate = z.strictObject({
  pluginId: z.string().describe('ID of the plug-in version to run.'),
  series: z
    .array(pluginJobSeries)
    .min(1)
    .describe('Input series in order, all from the same domain.'),
  priority: z
    .int()
    .optional()
    .describe('Queue priority. Higher values run first. Defaults to 0.'),
  force: z
    .literal(true)
    .optional()
    .describe('Allow a duplicate job with the same plug-in and inputs.')
});

export const pluginJobCreated = z.strictObject({
  jobId: z.string().describe('ID of the newly registered job.')
});

const changePriority = z.strictObject({
  priority: z
    .int()
    .describe('New priority for a waiting job. Higher values run first.')
});
const cancelJob = z.strictObject({
  status: z.literal('cancelled'),
  kill: z
    .boolean()
    .optional()
    .describe(
      'Also stop a job that has started preparing, sending input or running CAD. Defaults to false.'
    )
});

export const pluginJobPatch = z.union([
  cancelJob,
  z.strictObject({ status: z.literal('invalidated') }),
  changePriority
]);

export const adminJobQueuePatch = z.union([cancelJob, changePriority]);

const attachmentPattern = z.string().min(1);
export const pluginJobExportQuery = z
  .strictObject({
    compressionFormat,
    noAttachments: z.literal('1').optional().describe('Include only job.json.'),
    include: z
      .union([attachmentPattern, z.array(attachmentPattern)])
      .optional()
      .describe(
        'Glob relative to the output directory. Repeat to match any pattern.'
      )
  })
  .refine(q => !(q.noAttachments && q.include), {
    message: 'Cannot combine noAttachments and include.'
  });

export const pluginJobFeedbacks = z.array(pluginJobFeedback);

export const plugins = z.array(pluginDoc);

export const preferencesPatch = preferences.refine(
  atLeastOneKey,
  'At least one property is required'
);

export const seriesOrientation = z.strictObject({
  orientation: z
    .enum(['head-first', 'foot-first'])
    .optional()
    .describe('Direction of the series in the selected image range.')
});

const int = z
  .string()
  .regex(/^-?(0|[1-9][0-9]*)$/)
  .transform(Number);

// `uid` or `uid:start:end:delta`
const csVolumeSeries = z
  .string()
  .transform(s => s.split(':'))
  .pipe(
    z.union([
      z.tuple([z.string().min(1)]),
      z.tuple([z.string().min(1), int, int, int])
    ])
  )
  .transform(([seriesUid, start, end, delta]) =>
    start === undefined ? { seriesUid } : { seriesUid, start, end, delta }
  )
  .refine(s => s.delta !== 0, { message: 'delta must not be 0.' });

export const seriesExportCsVolumeQuery = z.strictObject({
  series: z
    .string()
    .transform(s => s.split(','))
    .pipe(z.array(csVolumeSeries).min(1).max(10))
    .describe(
      'Comma-separated list of up to 10 series. Use a UID or UID:start:end:delta. A UID alone selects the first continuous range with step 1.'
    ),
  compressionFormat,
  progressId
});

export const sessionCreate = z.union([
  z.strictObject({ username: z.string(), password: z.string() }),
  z.strictObject({ onetime: z.string() })
]);

export const tokenCreate = z.strictObject({
  description: z.string().min(1).max(32)
});

export const tokenCreated = z.strictObject({
  tokenId: z.string(),
  accessToken: z.string()
});
