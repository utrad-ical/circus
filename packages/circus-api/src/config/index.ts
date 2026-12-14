import loadConfig from '@utrad-ical/circus-lib/config';
import path from 'path';

const loadApiConfig = () =>
  loadConfig([path.join(import.meta.dirname, 'default.ts')]);

export default loadApiConfig;
