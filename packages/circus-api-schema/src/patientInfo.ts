import { z } from 'zod';
import { num } from './formats.ts';

export const patientInfo = z
  .strictObject({
    patientId: z
      .string()
      .optional()
      .describe('Patient ID recorded in the DICOM files.'),
    patientName: z.string().optional().describe('DICOM patient name.'),
    age: num().optional().describe('Patient age in years.'),
    birthDate: z
      .string()
      .regex(/^\d\d\d\d-\d\d-\d\d$/)
      .optional()
      .describe('Date of birth in YYYY-MM-DD format.'),
    sex: z
      .enum(['F', 'M', 'O'])
      .optional()
      .describe('Patient sex as recorded in DICOM.'),
    size: num().optional().describe('Patient height in meters.'),
    weight: num().optional().describe('Patient weight in kilograms.')
  })
  .describe(
    'Personal information that was written in corresponding DICOM files.'
  );
