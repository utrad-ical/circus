import { z } from 'zod';
import { color, num, sha1hex } from './formats.ts';

const numbers = () => z.array(num());

const point2 = () => z.tuple([num(), num()]);
const point3 = () => z.tuple([num(), num(), num()]);
const int3 = () => z.tuple([z.int(), z.int(), z.int()]);

// The appearance shared by all label types
const appearance = {
  color: color().describe('The hexadecimal color value of this label.'),
  alpha: num({ min: 0, max: 1 }).describe(
    'The alpha value of this label (1 is opaque).'
  )
};

const dataOf = <S extends z.core.$ZodLooseShape>(shape: S) =>
  z.strictObject({ ...appearance, ...shape });

const name = z.string().nullable().describe('The name of this label.');
const attributes = z
  .record(z.string(), z.unknown())
  .describe('Label attributes defined by the project.');

/**
 * A new label may lack the name and the attributes,
 * because a label of an old revision is saved again as is.
 */
const variantsOf = (forCreate: boolean) => {
  const variant = <T extends z.ZodType, D extends z.ZodType>(
    type: T,
    data: D
  ) =>
    z.strictObject({
      type: type.describe(
        'Label shape. Determines the geometry stored in data.'
      ),
      name: forCreate ? name.default(null) : name,
      attributes: forCreate ? attributes.default({}) : attributes,
      data: data.describe('Geometry and appearance of the label.')
    });
  return [
    variant(
      z.literal('voxel'),
      z.union([
        dataOf({ voxels: z.null().describe('An empty label.') }),
        dataOf({
          voxels: sha1hex().describe(
            'SHA-1 hash of the voxel mask. Upload the blob before saving the revision.'
          ),
          origin: int3().describe(
            'Voxel offset of the mask in the input volume, in x, y, z order.'
          ),
          size: int3().describe(
            'Mask dimensions in voxels along the x, y and z axes.'
          )
        })
      ])
    ),
    variant(
      z.enum(['cuboid', 'ellipsoid']),
      dataOf({
        min: numbers()
          .length(3)
          .describe(
            'Minimum x, y and z coordinates of the bounding box in mm.'
          ),
        max: numbers()
          .length(3)
          .describe('Maximum x, y and z coordinates of the bounding box in mm.')
      })
    ),
    variant(
      z.enum(['rectangle', 'ellipse']),
      dataOf({
        min: numbers()
          .length(2)
          .describe(
            'Minimum x and y coordinates of the bounding rectangle in mm.'
          ),
        max: numbers()
          .length(2)
          .describe(
            'Maximum x and y coordinates of the bounding rectangle in mm.'
          ),
        z: num().describe('Position of the plane along the z axis in mm.')
      })
    ),
    variant(
      z.literal('polyline'),
      dataOf({
        points: z
          .array(point2())
          .min(1)
          .describe('Ordered pairs of x and y coordinates in mm.'),
        z: num().describe('Position of the plane along the z axis in mm.')
      })
    ),
    variant(
      z.literal('point'),
      dataOf({
        location: numbers()
          .length(3)
          .describe('Point coordinates in mm, in x, y, z order.')
      })
    ),
    variant(
      z.literal('ruler'),
      dataOf({
        section: z
          .strictObject({
            origin: point3().describe('Origin of the viewing plane in mm.'),
            xAxis: point3().describe(
              'Horizontal vector spanning the plane in mm.'
            ),
            yAxis: point3().describe(
              'Vertical vector spanning the plane in mm.'
            )
          })
          .describe('Viewing plane used to place the ruler.'),
        start: point3().describe('First endpoint in mm.'),
        end: point3().describe('Second endpoint in mm.'),
        labelPosition: point2()
          .optional()
          .describe(
            'Text offset in viewer pixels relative to the first endpoint.'
          )
      })
    )
  ] as const;
};

/** A label stored in a revision of a case */
export const label = z
  .discriminatedUnion('type', variantsOf(false))
  .describe(
    'Information stored in `ClinicalCase.revisions[n].series[m].labels`.'
  );

/** A label in a new revision */
export const labelCreate = z.discriminatedUnion('type', variantsOf(true));
