import * as mr from 'multi-integer-range';
import type {
  DicomFileRepository,
  FunctionService,
  Logger
} from '@utrad-ical/circus-lib';
import { isDicomUid } from '@utrad-ical/circus-lib';
import type {
  DicomImporter,
  DicomTagReader,
  TransactionManager
} from './interface.ts';
import type { DicomUtilityRunner } from './utils/createDicomUtilityRunner.ts';
import { checkNewDomains } from './domains.ts';

interface Options {
  /**
   * Whether to compress the input file. `compress` means always
   * trying to compress the input DICOM file using the lossless JPEG algorithm.
   */
  compression: 'compress' | 'pass';
}

const createDicomImporter: FunctionService<
  DicomImporter,
  {
    dicomFileRepository: DicomFileRepository;
    logger: Logger;
    dicomTagReader: DicomTagReader;
    dicomUtilityRunner: DicomUtilityRunner;
    transactionManager: TransactionManager;
  }
> = async (
  options: Options,
  {
    dicomFileRepository,
    logger,
    dicomTagReader,
    dicomUtilityRunner,
    transactionManager
  }
) => {
  const importDicom = async (fileContent: ArrayBuffer, domain: string) => {
    // Read the DICOM file
    const { instanceNumber, studyDate, seriesDate, ...tags } =
      await dicomTagReader(fileContent);

    if (options.compression === 'compress') {
      fileContent = await dicomUtilityRunner.compress(fileContent);
    }

    if (typeof instanceNumber !== 'number') {
      throw new Error('Instance number not set');
    }

    const seriesUid = tags.seriesUid;
    if (!isDicomUid(seriesUid)) {
      throw new Error('Series UID of this DICOM file is invalid.');
    }

    try {
      await transactionManager.withTransaction(async models => {
        const series = await models.series.findById(seriesUid);

        logger.trace({ instanceNumber }, 'Importing DICOM instance');
        if (series) {
          if (series.domain !== domain)
            throw new Error('This series belongs to a different domain.');

          // Add image number
          const images = mr.append(
            mr.initialize(series.images),
            mr.normalize(instanceNumber)
          );
          await models.series.modifyOne(seriesUid, {
            images: mr.stringify(images)
          });
        } else {
          // Insert as a new series
          await checkNewDomains(models, [domain]);
          const doc = {
            ...tags,
            seriesDate: seriesDate || studyDate || null,
            images: String(instanceNumber),
            domain,
            storageId: 0
          };
          // The schema checks the values read from the tags (e.g., `sex`)
          await models.series.insert(
            doc as Parameters<typeof models.series.insert>[0]
          );
        }

        // Claim the UID before writing the file, even for concurrent first uploads.
        const seriesLoader = await dicomFileRepository.getSeries(seriesUid);
        await seriesLoader.save(instanceNumber, fileContent);
      });
      logger.trace({ instanceNumber }, 'DICOM instance imported');
    } catch (err) {
      logger.error({ err, instanceNumber }, 'DICOM instance import failed');
      throw err;
    }
  };

  return { importDicom };
};

createDicomImporter.dependencies = [
  'dicomFileRepository',
  'logger',
  'dicomTagReader',
  'dicomUtilityRunner',
  'transactionManager'
];

export default createDicomImporter;
