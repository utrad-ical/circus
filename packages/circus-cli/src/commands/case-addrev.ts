import { jsonBody } from '../utils/api.ts';
import type {
  CaseDetail,
  CaseRevision,
  CaseRevisionCreate,
  RevisionStatus
} from '@utrad-ical/circus-api-schema';
import JSON5 from 'json5';
import { isDeepStrictEqual } from 'node:util';
import { styleMessage } from '../utils/output.ts';
import { fetchWithSpinner } from '../utils/createAuthorizedFetch.ts';
import exec from '../utils/exec.ts';
import formatJsonDiff from '../utils/formatJsonDiff.ts';
import { defaultValidateString } from '../utils/inquiry.ts';
import launchEditor from '../utils/launchEditor.ts';
import readIds from '../utils/readIds.ts';
import type { CommandAction } from './CommandAction.ts';

interface Options {
  exec: string;
  desc?: string;
  editDesc?: boolean;
  status?: RevisionStatus;
  yes?: boolean;
  idsFrom?: string[];
  allRevs: boolean;
}

const withoutMetadata = (obj: CaseRevision | CaseRevisionCreate) => {
  const { series, attributes, status, description } = obj;
  return { series, attributes, status, description };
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
      const res = await fetchWithSpinner(
        fetch,
        `Retrieving case ${caseId}`,
        `cases/${caseId}`
      );
      const { revisions } = (await res.json()) as CaseDetail;
      const latestRevision = revisions[revisions.length - 1];
      const inputRev = allRevs ? revisions : latestRevision;

      const newRevStr = command
        ? await exec(command, JSON.stringify(inputRev), {
            ...process.env,
            CIRCUS_CASE_ID: caseId
          })
        : await launchEditor(
            `// Start from the latest revision with a fresh message and status.\n` +
              `// Edit the JSON below and close the editor.\n` +
              `// The 'creator' and 'date' fields will be ignored.\n` +
              `// Case ID: ${caseId}\n\n` +
              JSON.stringify(
                { ...latestRevision, status: undefined, description: '' },
                null,
                2
              ),
            'json'
          );

      const newRev = (() => {
        try {
          return withoutMetadata(JSON5.parse(newRevStr) as CaseRevisionCreate);
        } catch (err: any) {
          console.error('The filter command returned the following:');
          console.error(newRevStr + '\n');
          throw new Error(
            `Error parsing output from the filter command: ${err.message}`
          );
        }
      })();

      // A filter can restore any input revision, including an old approval.
      if (options.status !== undefined) newRev.status = options.status;
      else if (
        command &&
        (allRevs ? revisions : [latestRevision]).some(
          r => r.status === newRev.status
        )
      )
        newRev.status = undefined;

      if (desc !== undefined) {
        newRev.description = desc;
      } else if (!editDesc) {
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
          const currentRev = withoutMetadata(latestRevision);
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
        if (
          !(await prompts.confirm({ message: 'Is this okay?', default: false }))
        ) {
          console.error('Operation cancelled.');
          return;
        }
      }

      await fetchWithSpinner(
        fetch,
        `Saving a revision to ${caseId}`,
        `cases/${caseId}/revision`,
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
