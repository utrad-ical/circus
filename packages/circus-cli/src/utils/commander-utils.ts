import { caseTags } from '@utrad-ical/circus-api-schema';
import { InvalidArgumentError, Option } from 'commander';

export const int = (opts: { min?: number; max?: number } = {}) => {
  return (value: string) => {
    if (!/^-?(0|[1-9][0-9]*)$/.test(value))
      throw new InvalidArgumentError(`Not a valid integer.`);
    const i = parseInt(value, 10);
    if (!Number.isSafeInteger(i))
      throw new InvalidArgumentError(`Not a valid integer.`);
    if (typeof opts.min === 'number' && i < opts.min)
      throw new InvalidArgumentError(`Must not be smaller than ${opts.min}.`);
    if (typeof opts.max === 'number' && i > opts.max)
      throw new InvalidArgumentError(`Must not be greater than ${opts.max}.`);
    return i;
  };
};

export const collect = (value: string, previous: string[] = []) => [
  ...previous,
  value
];

export const idsFromOption = () =>
  new Option(
    '-f, --ids-from <file>',
    'read one ID per line from a single file (blank lines, # comments and duplicates are ignored)'
  ).argParser((value: string, previous?: string) => {
    if (previous !== undefined)
      throw new InvalidArgumentError('Specify --ids-from only once.');
    if (!value || value === '-')
      throw new InvalidArgumentError(
        'Specify an ID file. Standard input is not supported.'
      );
    return value;
  });

export const parseCaseTags = (names: string[]) => {
  const result = caseTags.safeParse(names);
  if (!result.success) throw new Error(result.error.issues[0].message);
  return result.data;
};
