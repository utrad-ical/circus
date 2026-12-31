import { promises as fs } from 'node:fs';

const readIds = async (args: string[], files?: string[]): Promise<string[]> => {
  if (args.length && files)
    throw new Error('Use either positional IDs or --ids-from.');
  if (!args.length && !files)
    throw new Error('Specify IDs or use --ids-from <file...>.');
  const ids = files
    ? await Promise.all(
        files.map(async file => {
          return (await fs.readFile(file, 'utf8'))
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.length && !line.startsWith('#'));
        })
      ).then(arr => arr.flat())
    : args;
  return Array.from(new Set(ids));
};

export default readIds;
