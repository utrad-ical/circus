import type { MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { RsEnv } from '../../types.ts';
import type PartialVolumeDescriptor from '../../../volume/PartialVolumeDescriptor.ts';
import { isDicomUid } from '@utrad-ical/circus-lib';
import { isValidPartialVolumeDescriptor } from '../../../volume/PartialVolumeDescriptor.ts';

import type { VolumeProvider } from '../../helper/createVolumeProvider.ts';
import validate from '../middleware/validate.ts';
import type { ValidatorRules } from '../../../common/Validator.ts';
import * as mr from 'multi-integer-range';

/**
 * Creates a middleware that injects `VolumeAccessor` to the request context.
 * A VolumeAccessor is bound to a specific series UID
 * provided via the request URL.
 */
export default function loadVolumeProvider(
  volumeProvider: VolumeProvider
): [MiddlewareHandler<RsEnv>, MiddlewareHandler<RsEnv>] {
  const rules: ValidatorRules = {
    start: ['Start image no', undefined, 'isInt', 'toInt'],
    end: ['End image no', undefined, 'isInt', 'toInt'],
    delta: ['delta', undefined, 'isInt', 'toInt']
  };

  const main: MiddlewareHandler<RsEnv> = async (ctx, next) => {
    const series = ctx.req.param('sid');
    if (!series || !isDicomUid(series)) {
      throw new HTTPException(400, {
        message: 'Invalid series UID'
      });
    }

    const volumeAccessor = await volumeProvider(series);

    let partialVolumeDescriptor: PartialVolumeDescriptor | undefined;
    const { images } = volumeAccessor;
    const { start, end, delta } = ctx.var.rsQuery;
    if (start !== undefined || end !== undefined || delta !== undefined) {
      if (
        !isValidPartialVolumeDescriptor({ start, end, delta }) ||
        !mr.has(images, mr.normalize(start)) ||
        !mr.has(images, mr.normalize(end))
      ) {
        throw new HTTPException(400, {
          message: 'Volume descriptor is invalid'
        });
      }
      partialVolumeDescriptor = { start, end, delta };
    }

    ctx.set('partialVolumeDescriptor', partialVolumeDescriptor);
    ctx.set('volumeAccessor', volumeAccessor);
    await next();
  };

  return [validate(rules), main];
}
