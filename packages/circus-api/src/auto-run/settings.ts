import {
  autoRunSettings,
  defaultAutoRunSettings
} from '@utrad-ical/circus-api-schema';
import type { Models } from '../interface.ts';

export const settingsKey = 'autoRun';

export const readSettings = async (models: Models) => {
  const param = await models.serverParam.findById(settingsKey);
  return {
    updatedAt: param?.updatedAt ?? null,
    settings: param
      ? autoRunSettings.parse(param.value)
      : defaultAutoRunSettings()
  };
};
