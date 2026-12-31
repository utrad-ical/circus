import { jsonBody } from '../utils/api.ts';
import {
  type CaseDetail,
  type RevisionStatus,
  revisionCreate
} from '@utrad-ical/circus-api-schema';
import JSON5 from 'json5';
import { isDeepStrictEqual } from 'node:util';
import { styleMessage } from '../utils/output.ts';
import { fetchWithSpinner } from '../utils/createAuthorizedFetch.ts';
import { runFilter } from '../utils/exec.ts';
import formatJsonDiff from '../utils/formatJsonDiff.ts';
import { defaultValidateString } from '../utils/inquiry.ts';
import launchEditor from '../utils/launchEditor.ts';
import readIds from '../utils/readIds.ts';
import type { CommandAction, Prompts } from './CommandAction.ts';

interface Options {
  exec?: string;
  desc?: string;
  editDesc?: boolean;
  status?: RevisionStatus;
  yes?: boolean;
  idsFrom?: string[];
  allRevs?: boolean;
}

const parseRevision = (text: string, options: Options) => {
  const source = options.exec ? 'Filter output' : 'Edited revision';
  let value: unknown;
  try {
    value = JSON5.parse(text);
  } catch (err) {
    throw new Error(
      `${source} contains invalid JSON. ${(err as Error).message}`
    );
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${source} must be a single revision object.`);

  const data: Record<string, unknown> = { ...value };
  delete data.creator;
  delete data.date;
  if (options.status !== undefined) data.status = options.status;
  if (!options.editDesc) data.description = options.desc ?? '';
  const result = revisionCreate.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue.path.length ? ` at ${issue.path.join('.')}` : '';
    throw new Error(`${source} is invalid${path}. ${issue.message}`);
  }
  return result.data;
};

const confirmRevision = async (
  prompts: Prompts,
  caseId: string,
  multiple: boolean
) => {
  if (!multiple)
    return (await prompts.confirm({ message: 'Is this okay?', default: false }))
      ? 'save'
      : 'abort';
  return prompts.select({
    message: `Save this revision for ${caseId}?`,
    choices: [
      { name: 'Save', value: 'save' },
      { name: 'Skip this case', value: 'skip' },
      { name: 'Abort', value: 'abort' }
    ],
    default: 'skip'
  });
};

const action: CommandAction = ({ getFetch, prompts, isInputTTY }) => {
  return async (args: string[], options: Options) => {
    const { exec: command, desc, editDesc, yes, idsFrom, allRevs } = options;

    if (yes && desc === undefined && !editDesc)
      throw new Error(
        "You must set either '-d (--desc)' or '-D (--edit-desc)' to enable '-y (--yes)'"
      );
    if (desc !== undefined && editDesc) {
      throw new Error(
        "You cannot use both '-d (--desc)' and '-D (--edit-desc)'"
      );
    }
    if (allRevs && !command)
      throw new Error(
        "You must set '-e (--exec)' option to enable '-a (--all-revs)'"
      );

    const caseIds = await readIds(args, idsFrom);
    if (!caseIds.length)
      throw new Error('No case IDs found in the input files.');

    if (!isInputTTY && (!command || !yes))
      throw new Error(
        'In non-interactive mode, use --exec and --yes with --desc or --edit-desc.'
      );
    const fetch = getFetch();
    for (const caseId of caseIds) {
      const path = 'cases/' + encodeURIComponent(caseId);
      const res = await fetchWithSpinner(
        fetch,
        `Retrieving case ${caseId}`,
        path
      );
      const { revisions } = (await res.json()) as CaseDetail;
      const latestRevision = revisions[revisions.length - 1];
      const inputRev = allRevs ? revisions : latestRevision;

      const newRevStr = command
        ? await runFilter(command, JSON.stringify(inputRev), caseId)
        : await launchEditor(
            `// Edit the JSON below and close the editor.\n` +
              `// The 'creator' and 'date' fields will be ignored.\n` +
              `// Case ID: ${caseId}\n\n` +
              JSON.stringify({ ...latestRevision, description: '' }, null, 2),
            'json'
          );

      const newRev = parseRevision(newRevStr, options);
      if (desc === undefined && !editDesc) {
        newRev.description = await prompts.input({
          message: 'Revision description (optional):',
          validate: value => !value || defaultValidateString(value)
        });
      }

      if (!yes) {
        if (allRevs) {
          console.error(styleMessage('cyan', 'Processed JSON:'));
          console.error(JSON.stringify(newRev, null, 2));
        } else {
          const { creator, date, ...currentRev } = latestRevision;
          if (isDeepStrictEqual(newRev, currentRev)) {
            console.error(
              styleMessage('bgYellow', 'WARN'),
              'No change has been made to the latest revision!'
            );
          } else {
            console.error(styleMessage('cyan', 'Diff:'));
            console.error(
              formatJsonDiff(currentRev, newRev, {
                before: 'Current revision',
                after: 'New revision'
              })
            );
          }
        }
        const decision = await confirmRevision(
          prompts,
          caseId,
          caseIds.length > 1
        );
        if (decision === 'skip') continue;
        if (decision === 'abort') {
          console.error('Operation cancelled.');
          return;
        }
      }

      await fetchWithSpinner(
        fetch,
        `Saving a revision to ${caseId}`,
        `${path}/revision`,
        {
          method: 'POST',
          ...jsonBody(newRev),
          expect: { status: 201, type: null }
        }
      );
    }
  };
};

export default action;
