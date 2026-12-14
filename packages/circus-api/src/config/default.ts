import { isContainerMode } from '@utrad-ical/circus-lib/config';
import os from 'os';

export interface Configuration {
  [service: string]: {
    type?: string;
    options?: any;
  };
}

export const dicomUtilityRunnerDockerImage =
  'circuscad/dicom_utility:2.0.0-beta3';

const defaultMongoUrl = isContainerMode
  ? 'mongodb://mongo/circus-api'
  : 'mongodb://localhost:27017/circus-api';
const defaultRunnerEndpoint = isContainerMode
  ? 'http://job-runner:8080'
  : 'http://127.0.0.1:8082';
const token = process.env.CIRCUS_RUNNER_TOKEN;
const defaults: Configuration = {
  jobManager: {
    options: {
      runners: token
        ? [{ id: 'local', endpoint: defaultRunnerEndpoint, token }]
        : []
    }
  },
  dicomFileRepository: {
    type: 'StaticDicomFileRepository',
    options: { dataDir: '/var/circus/data/dicom', useHash: false }
  },
  apiServer: {
    options: {
      host: 'localhost',
      port: 8080,
      pluginResultsPath: '/var/circus/data/plugin-results',
      pluginCachePath: '/var/circus/data/plugin-cache',
      // URL of CIRCUS RS as seen from the browser. A path on the same origin
      // as the web UI is recommended, so that the session cookie is sent
      dicomImageServerUrl:
        (isContainerMode && process.env.DICOM_IMAGE_SERVER_URL) || '/rs',
      debug: false,
      // Maximum size of each uploaded DICOM file (not of an archive)
      uploadFileSizeMaxBytes: 200 * 1024 * 1024
    }
  },
  database: {
    options: { mongoUrl: defaultMongoUrl }
  },
  blobStorage: {
    type: 'LocalStorage',
    options: { dataDir: '/var/circus/data/labels' }
  },
  dicomTagReader: { options: {} },
  dicomImporter: {
    options: { compression: 'pass' }
  },
  dicomUtilityRunner: {
    options: {
      maxConcurrency: 3,
      dockerImage: dicomUtilityRunnerDockerImage
    }
  },
  dicomExtractorWorker: {
    options: {
      // Controls the number of maximum threds to parse DICOM files.
      maxConcurrency: os.cpus().length
    }
  },
  authProvider: {
    type: 'DefaultAuthProvider'
  },
  transactionManager: {
    options: {
      maxCommitTimeMS: 10000
    }
  },
  rsWSServer: {
    options: {
      perMessageDeflate: false
    }
  }
};

export default defaults;
