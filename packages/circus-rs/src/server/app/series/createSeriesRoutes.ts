import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import { compress } from 'hono/compress';
import type { FunctionService } from '@utrad-ical/circus-lib';
import type ImageEncoder from '../../helper/image-encoder/ImageEncoder.ts';
import type { VolumeProvider } from '../../helper/createVolumeProvider.ts';
import type { RsEnv } from '../../types.ts';
import loadFromVolumeProvider from './loadFromVolumeProvider.ts';
import metadata from './metadata.ts';
import { volume } from './volume.ts';
import scan from './scan.ts';

export type SeriesRoutes = (
  authorize?: MiddlewareHandler<RsEnv>
) => Hono<RsEnv>;

const createSeriesRoutes: FunctionService<
  SeriesRoutes,
  {
    volumeProvider: VolumeProvider;
    imageEncoder: ImageEncoder;
  }
> = async (_options, { volumeProvider, imageEncoder }) => {
  const load = loadFromVolumeProvider(volumeProvider);
  return (authorize = (_ctx, next) => next()) => {
    const app = new Hono<RsEnv>();
    app.use(async (ctx, next) => {
      await next();
      if (ctx.res.status >= 400) ctx.header('Cache-Control', 'no-store');
    });
    app.get('/:sid/metadata', authorize, ...load, ...metadata());
    app.get('/:sid/volume', authorize, ...load, compress(), volume);
    app.get('/:sid/scan', authorize, ...load, ...scan({ imageEncoder }));
    return app;
  };
};

createSeriesRoutes.dependencies = ['volumeProvider', 'imageEncoder'];

export default createSeriesRoutes;
