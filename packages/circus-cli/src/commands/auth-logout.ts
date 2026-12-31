import { promises as fs } from 'node:fs';
import { styleMessage } from '../utils/output.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ configPath, prompts, isInputTTY }) => {
  return async () => {
    try {
      await fs.lstat(configPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      console.error('No saved connection to remove.');
      return;
    }
    if (!isInputTTY)
      throw new Error(
        'Run "auth logout" in a terminal to confirm removal of the saved connection.'
      );
    if (
      !(await prompts.confirm({
        message: 'Are you sure you want to log out?',
        default: false
      }))
    )
      return;

    await fs.rm(configPath, { force: true });
    console.error(styleMessage('green', 'Config file deleted successfully'));
  };
};

export default action;
