import { createJobManager } from './job-manager/createJobManager.ts';
import createDicomVoxelDumper, {
  type DicomVoxelDumper
} from './job-manager/createDicomVoxelDumper.ts';
import type { RsServices } from '@utrad-ical/circus-rs/server';
import { configureRsServiceLoader } from '@utrad-ical/circus-rs/server';
import { createLoggerFactory, ServiceLoader } from '@utrad-ical/circus-lib';
import path from 'path';
import type {
  Database,
  Validator,
  DicomImporter,
  DicomTagReader,
  Models,
  AuthProvider,
  TransactionManager
} from './interface.ts';
import type Storage from './storage/Storage.ts';
import type { Server } from 'node:http';
import type { DicomUtilityRunner } from './utils/createDicomUtilityRunner.ts';
import createDicomUtilityRunner from './utils/createDicomUtilityRunner.ts';
import type { MhdPacker } from './case/createMhdPacker.ts';
import type { ProgressManager } from './createProgressManager.ts';
import type { VerifyUser } from './middleware/auth/createVerifyUser.ts';
import type { SeriesOrientationResolver } from './utils/createSeriesOrientationResolver.ts';

export type Services = RsServices & {
  theCommand: unknown;
  jobManager: ReturnType<typeof createJobManager>;
  dicomVoxelDumper: DicomVoxelDumper;
  apiServer: Server;
  database: Database;
  validator: Validator;
  models: Models;
  dicomImporter: DicomImporter;
  blobStorage: Storage;
  dicomTagReader: DicomTagReader;
  dicomUtilityRunner: DicomUtilityRunner;
  progressManager: ProgressManager;
  mhdPacker: MhdPacker;
  verifyUser: VerifyUser;
  authProvider: AuthProvider;
  defaultAuthProvider: AuthProvider;
  transactionManager: TransactionManager;
  seriesOrientationResolver: SeriesOrientationResolver;
};

export type ApiServiceLoader = ServiceLoader<Services>;

const createServiceLoader = async (config: any) => {
  const loader = new ServiceLoader<Services>({
    ...config,
    // Preserve the fallback provider option in existing configurations.
    verifyUser: config.auth ?? config.oauthServer ?? {}
  });
  configureRsServiceLoader(loader);
  loader.register('dicomVoxelDumper', createDicomVoxelDumper);
  loader.registerFactory('jobManager', async () =>
    createJobManager(config.jobManager.options, {
      db: (await loader.get('database')).db,
      dicomVoxelDumper: await loader.get('dicomVoxelDumper'),
      logger: await loader.get('logger'),
      pluginResultsPath: config.apiServer.options.pluginResultsPath
    })
  );
  loader.registerModule(
    'apiServer',
    path.join(import.meta.dirname, 'createApp')
  );
  loader.registerModule(
    'database',
    path.join(import.meta.dirname, 'db/connectDb')
  );
  const createLogger = createLoggerFactory('apiLogger', 'api');
  loader.registerFactory('logger', async config => {
    const logger = await createLogger(config);
    if (Object.hasOwn(config, 'rsLogger')) {
      logger
        .child({}, { level: 'warn' })
        .warn(
          { setting: 'rsLogger' },
          'RS uses the API logger. Remove rsLogger and use apiLogger.options.level.'
        );
    }
    return logger;
  });
  loader.registerModule(
    'validator',
    path.join(import.meta.dirname, 'createValidator')
  );
  loader.registerModule(
    'models',
    path.join(import.meta.dirname, 'db/createModels')
  );
  loader.registerModule(
    'dicomImporter',
    path.join(import.meta.dirname, 'createDicomImporter')
  );
  loader.registerModule(
    'dicomTagReader',
    path.join(import.meta.dirname, 'utils/createDicomTagReader')
  );
  loader.register('dicomUtilityRunner', createDicomUtilityRunner);

  loader.registerDirectory(
    'blobStorage',
    path.join(import.meta.dirname, 'storage'),
    'MemoryStorage'
  );
  loader.registerModule(
    'progressManager',
    path.join(import.meta.dirname, 'createProgressManager')
  );
  loader.registerModule(
    'mhdPacker',
    path.join(import.meta.dirname, 'case/createMhdPacker')
  );
  loader.registerModule(
    'verifyUser',
    path.join(import.meta.dirname, 'middleware/auth/createVerifyUser')
  );
  loader.registerDirectory(
    'authProvider',
    path.join(import.meta.dirname, 'middleware/auth/authProvider'),
    'DefaultAuthProvider'
  );
  loader.registerModule(
    'defaultAuthProvider',
    path.join(
      import.meta.dirname,
      'middleware/auth/authProvider/DefaultAuthProvider'
    )
  );
  loader.registerModule(
    'transactionManager',
    path.join(import.meta.dirname, 'createTransactionManager')
  );
  loader.registerModule(
    'seriesOrientationResolver',
    path.join(import.meta.dirname, 'utils/createSeriesOrientationResolver')
  );
  return loader as ApiServiceLoader;
};

export default createServiceLoader;
