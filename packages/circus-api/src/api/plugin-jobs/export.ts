import { openAsBlob } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import {
  pluginJobExportQuery,
  pluginJobView
} from '@utrad-ical/circus-api-schema';
import { requestId } from '@utrad-ical/circus-api-schema/job-runner';
import { httpError } from '../../middleware/errorHandler.ts';
import type { RouteMiddleware } from '../../typings/middlewares.ts';
import createArchiveWriter from '../../utils/createArchiveWriter.ts';
import type { exportPluginJob, getAttachmentList } from './routes.ts';

const listAttachments = async (base: string, jobId: string) => {
  if (!requestId.safeParse(jobId).success) throw httpError(404);
  const dir = path.join(base, jobId);
  const entries = await readdir(dir, {
    recursive: true,
    withFileTypes: true
  }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return undefined;
    throw err;
  });
  return entries
    ?.filter(entry => entry.isFile())
    .map(entry =>
      path
        .relative(dir, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join('/')
    )
    .sort();
};

export const handleGetAttachmentList: RouteMiddleware<
  typeof getAttachmentList
> =
  ({ pluginResultsPath }) =>
  async (ctx, json) => {
    return json(
      (await listAttachments(pluginResultsPath, ctx.var.job.jobId)) ?? []
    );
  };

export const handleExport: RouteMiddleware<typeof exportPluginJob> =
  ({ pluginResultsPath, validator, logger }) =>
  async ctx => {
    const { job } = ctx.var;
    const { jobId, status } = job;
    if (!requestId.safeParse(jobId).success) throw httpError(404);
    if (status !== 'finished')
      throw httpError(422, `Job is not finished (status: ${status}).`);

    const query = pluginJobExportQuery.safeParse(ctx.var.query);
    if (!query.success) throw httpError(400, query.error.issues[0].message);
    const { compressionFormat, noAttachments, include } = query.data;
    const patterns = typeof include === 'string' ? [include] : include;
    // Match only paths found in this job. Never use a client pattern for filesystem traversal.
    const files = noAttachments
      ? []
      : await listAttachments(pluginResultsPath, jobId);
    if (!files) throw httpError(404, 'Job output directory not found.');
    const metadata = await validator.validate(pluginJobView, job, 'encode');
    const writer = createArchiveWriter(compressionFormat);
    const pack = async () => {
      await writer.add(`${jobId}/job.json`, JSON.stringify(metadata, null, 2));
      for (const file of files) {
        if (
          patterns &&
          !patterns.some(pattern => path.posix.matchesGlob(file, pattern))
        )
          continue;
        const blob = await openAsBlob(
          path.join(pluginResultsPath, jobId, file)
        );
        await writer.add(`${jobId}/output/${file}`, blob.stream(), blob.size);
      }
      await writer.close();
    };
    pack().catch(err => {
      if (!ctx.req.raw.signal.aborted)
        logger.error({ jobId, err }, 'Job export failed');
      writer.abort(err);
    });
    const zip = compressionFormat === 'zip';
    return ctx.body(writer.readable, 200, {
      'Content-Type': zip ? 'application/zip' : 'application/gzip',
      'Content-Disposition': `attachment; filename="${jobId}.${zip ? 'zip' : 'tar.gz'}"`
    });
  };
