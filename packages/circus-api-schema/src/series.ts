import { myListIds } from './myList.ts';
import { z } from 'zod';
import { dateField, dicomUid, multiIntegerRange, num } from './formats.ts';
import { patientInfo } from './patientInfo.ts';

/** A DICOM series in the database */
export const seriesDoc = z
  .strictObject({
    seriesUid: dicomUid().describe('The series instance UID.'),
    studyUid: dicomUid().describe('The study instance UID.'),
    width: num().describe('Number of pixel columns in each image.'),
    height: num().describe('Number of pixel rows in each image.'),
    images: multiIntegerRange().describe(
      'DICOM instance numbers as comma-separated values and inclusive ranges, e.g. 1-40,51-96.'
    ),
    seriesDate: dateField()
      .nullable()
      .describe(
        'The date and time the series was taken (Study Date and Time if Series Date is absent).'
      ),
    modality: z
      .string()
      .max(10)
      .describe('DICOM modality code, such as CT or MR.'),
    seriesDescription: z.string().describe('DICOM series description.'),
    bodyPart: z.string().describe('Body part examined.'),
    stationName: z.string().describe('Name of the acquisition station.'),
    modelName: z.string().describe('Model of the imaging device.'),
    manufacturer: z.string().describe('Manufacturer of the imaging device.'),
    storageId: num().describe('Storage identifier assigned to the series.'),
    patientInfo,
    parameters: z
      .record(z.string(), z.unknown())
      .describe('Additional key-value pairs retrieved from the DICOM file.'),
    domain: z.string().describe('Domain controlling access to the images.'),
    createdAt: dateField().describe('When the series was first imported.'),
    updatedAt: dateField().describe('When the series was last updated.')
  })
  .describe('Represents a DICOM series.');

/** A series shown to a user, without the patient info unless allowed */
export const seriesForUser = seriesDoc.extend({
  patientInfo: patientInfo.optional()
});

export const seriesSearchResult = seriesForUser.extend({ myListIds });

const fileReason = z.strictObject({
  file: z.string().describe('File name or path in the upload.'),
  reason: z.string().describe('Why the file was skipped or failed.')
});

/** The result of importing uploaded files */
export const seriesImportSummary = z.strictObject({
  imported: z.int().describe('Number of DICOM files imported.'),
  skipped: z
    .array(fileReason)
    .describe('Files skipped without an import error.'),
  errors: z.array(fileReason).describe('Files that failed to import.')
});
