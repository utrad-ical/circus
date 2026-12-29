import { isDeepStrictEqual } from 'node:util';
import type { Models } from './interface.ts';
import { checkNewDomains } from './domains.ts';
import { httpError } from './middleware/errorHandler.ts';

const seriesDomains = async (models: Models, filter: object) => {
  const rows = await models.series.aggregate([
    { $match: filter },
    { $project: { _id: 0, seriesUid: 1, domain: 1 } }
  ]);
  return new Map<string, string>(rows.map(s => [s.seriesUid, s.domain]));
};

// Called inside a transaction, including the preview before the CLI prompt.
export const planDomainChange = async (
  models: Models,
  filter: object | string,
  to: string
) => {
  await checkNewDomains(models, [to]);
  const moving = await seriesDomains(
    models,
    typeof filter === 'string' ? { seriesUid: filter } : filter
  );
  if (typeof filter === 'string' && !moving.size)
    throw httpError(404, 'Series not found.');
  for (const [uid, domain] of moving) {
    if (domain === to) moving.delete(uid);
  }
  const cases = new Map<string, string[]>();
  const jobs = new Set<string>();
  if (!moving.size) return { moving, cases, jobs };

  const selected = { $in: [...moving.keys()] };
  const affectedJobs: { jobId: string; status: string; uids: string[] }[] =
    await models.pluginJob.aggregate([
      { $match: { 'series.seriesUid': selected } },
      { $project: { _id: 0, jobId: 1, status: 1, uids: '$series.seriesUid' } }
    ]);
  if (
    affectedJobs.some(
      job => job.status === 'in_queue' || job.status === 'processing'
    )
  )
    throw httpError(
      409,
      'A selected series is used by a queued or running job.'
    );

  const affectedCases: { caseId: string; uids: string[] }[] =
    await models.clinicalCase.aggregate([
      { $match: { 'revisions.series.seriesUid': selected } },
      {
        $project: {
          _id: 0,
          caseId: 1,
          uids: {
            $reduce: {
              input: '$revisions',
              initialValue: [],
              in: { $setUnion: ['$$value', '$$this.series.seriesUid'] }
            }
          }
        }
      }
    ]);

  // Resolve other inputs once for the entire batch, including past revisions.
  const others = new Set<string>();
  for (const { uids } of [...affectedCases, ...affectedJobs]) {
    for (const uid of uids) if (!moving.has(uid)) others.add(uid);
  }
  const remaining = others.size
    ? await seriesDomains(models, { seriesUid: { $in: [...others] } })
    : new Map<string, string>();
  if (remaining.size !== others.size)
    throw httpError(409, 'A referenced series could not be found.');

  const resultingDomains = (uids: string[], kind: string) => {
    const domains = new Set<string>();
    for (const uid of uids) {
      if (!moving.has(uid)) domains.add(remaining.get(uid)!);
    }
    // An existing mixed case can be repaired by moving into one of its domains.
    if (domains.size && !domains.has(to))
      throw httpError(
        409,
        `This change would mix domains in a ${kind}. Move all related series together.`
      );
    return [...domains.add(to)].sort();
  };
  for (const { caseId, uids } of affectedCases)
    cases.set(caseId, resultingDomains(uids, 'case'));
  for (const { jobId, uids } of affectedJobs) {
    resultingDomains(uids, 'job');
    jobs.add(jobId);
  }
  return { moving, cases, jobs };
};

export const changeSeriesDomain = async (
  models: Models,
  filter: object | string,
  to: string,
  preview?: Awaited<ReturnType<typeof planDomainChange>>
) => {
  const plan = await planDomainChange(models, filter, to);
  if (preview && !isDeepStrictEqual(preview, plan))
    throw httpError(
      409,
      'The selection or its references changed. Run the command again.'
    );
  if (!plan.moving.size) return;

  // Preserve updatedAt: Auto Run uses it as the last image arrival time.
  await models.series.unsafe_updateMany(
    { seriesUid: { $in: [...plan.moving.keys()] } },
    { $set: { domain: to } }
  );
  const singleDomain: string[] = [];
  for (const [caseId, domains] of plan.cases) {
    if (domains.length === 1) singleDomain.push(caseId);
    else
      await models.clinicalCase.unsafe_updateMany(
        { caseId },
        { $set: { domains } }
      );
  }
  if (singleDomain.length)
    await models.clinicalCase.unsafe_updateMany(
      { caseId: { $in: singleDomain } },
      { $set: { domains: [to] } }
    );
};
