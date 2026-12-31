import type { CaseTagsPatch } from '@utrad-ical/circus-api-schema';
import readIds from '../utils/readIds.ts';
import type { CommandAction } from './CommandAction.ts';
import type { TagOperation } from './case-tag.args.ts';

interface Options {
  idsFrom?: string[];
  yes?: boolean;
}

const action =
  (operation: TagOperation): CommandAction =>
  ({ getFetch, isInputTTY, prompts }) => {
    const update = async (
      tags: string[],
      args: string[],
      { idsFrom, yes }: Options
    ) => {
      if (tags.some(tag => !tag.trim())) throw new Error('Specify a tag name.');
      const caseIds = await readIds(args, idsFrom);
      if (!caseIds.length)
        throw new Error('No case IDs found in the input files.');
      if (caseIds.length > 1000)
        throw new Error('Specify up to 1000 case IDs at a time.');

      const count = `${caseIds.length} ${caseIds.length === 1 ? 'case' : 'cases'}`;
      if (operation === 'clear' && !yes) {
        if (!isInputTTY)
          throw new Error(
            'Use --yes to confirm clearing tags in non-interactive mode.'
          );
        const confirmed = await prompts.confirm({
          message: `Remove all tags from ${count}?`,
          default: false
        });
        if (!confirmed) return;
      }

      await getFetch()('cases/tags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation: operation === 'clear' ? 'set' : operation,
          tags,
          caseIds
        } satisfies CaseTagsPatch)
      });
      console.log(`Updated tags for ${count}.`);
    };

    return operation === 'clear'
      ? (args: string[], options: Options) => update([], args, options)
      : (tag: string, args: string[], options: Options) =>
          update([tag], args, options);
  };

export default action;
