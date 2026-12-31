import { readFile } from 'node:fs/promises';

const readIds = async (args: string[], file?: string): Promise<string[]> => {
  if (args.length && file)
    throw new Error('Use either positional IDs or --ids-from.');
  if (!args.length && !file)
    throw new Error('Specify IDs or use --ids-from <file>.');
  const ids = file
    ? (await readFile(file, 'utf8'))
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length && !line.startsWith('#'))
    : args;
  return Array.from(new Set(ids));
};

export default readIds;
