#!/usr/bin/env node

import { confirm, input, password, select } from '@inquirer/prompts';
import { Command } from 'commander';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { styleText } from 'node:util';
import type { CommandAction, Prompts } from './commands/CommandAction.ts';
import { getConfigPath, loadCliConnection } from './utils/cliConfig.ts';
import createAuthorizedFetch, {
  type AuthorizedFetch
} from './utils/createAuthorizedFetch.ts';

import authLogin from './commands/auth-login.ts';
import authLoginArgs from './commands/auth-login.args.ts';
import authLogout from './commands/auth-logout.ts';
import authLogoutArgs from './commands/auth-logout.args.ts';
import authStatus from './commands/auth-status.ts';
import authStatusArgs from './commands/auth-status.args.ts';
import blobGet from './commands/blob-get.ts';
import blobGetArgs from './commands/blob-get.args.ts';
import blobPost from './commands/blob-post.ts';
import blobPostArgs from './commands/blob-post.args.ts';
import caseAddrev from './commands/case-addrev.ts';
import caseAddrevArgs from './commands/case-addrev.args.ts';
import caseCreate from './commands/case-create.ts';
import caseCreateArgs from './commands/case-create.args.ts';
import caseDeleteArgs from './commands/case-delete.args.ts';
import caseExport from './commands/case-export.ts';
import caseExportArgs from './commands/case-export.args.ts';
import caseSearch from './commands/case-search.ts';
import caseSearchArgs from './commands/case-search.args.ts';
import caseShow from './commands/case-show.ts';
import caseShowArgs from './commands/case-show.args.ts';
import caseTag from './commands/case-tag.ts';
import caseTagArgs from './commands/case-tag.args.ts';
import deleteResource from './commands/delete.ts';
import get from './commands/get.ts';
import getArgs from './commands/get.args.ts';
import jobCreate from './commands/job-create.ts';
import jobCreateArgs from './commands/job-create.args.ts';
import jobCancel from './commands/job-cancel.ts';
import jobCancelArgs from './commands/job-cancel.args.ts';
import jobQueue from './commands/job-queue.ts';
import jobQueueArgs from './commands/job-queue.args.ts';
import jobShow from './commands/job-show.ts';
import jobShowArgs from './commands/job-show.args.ts';
import jobResults from './commands/job-results.ts';
import jobResultsArgs from './commands/job-results.args.ts';
import jobAttachments from './commands/job-attachments.ts';
import jobAttachmentsArgs from './commands/job-attachments.args.ts';
import jobExport from './commands/job-export.ts';
import jobExportArgs from './commands/job-export.args.ts';
import jobWatch from './commands/job-watch.ts';
import jobWatchArgs from './commands/job-watch.args.ts';
import jobSearch from './commands/job-search.ts';
import jobSearchArgs from './commands/job-search.args.ts';
import mylistCreate from './commands/mylist-create.ts';
import mylistCreateArgs from './commands/mylist-create.args.ts';
import mylistDelete from './commands/mylist-delete.ts';
import mylistDeleteArgs from './commands/mylist-delete.args.ts';
import mylistItems from './commands/mylist-items.ts';
import mylistItemsArgs from './commands/mylist-items.args.ts';
import mylistList from './commands/mylist-list.ts';
import mylistListArgs from './commands/mylist-list.args.ts';
import mylistRename from './commands/mylist-rename.ts';
import mylistRenameArgs from './commands/mylist-rename.args.ts';
import mylistShow from './commands/mylist-show.ts';
import mylistShowArgs from './commands/mylist-show.args.ts';
import patch from './commands/patch.ts';
import patchArgs from './commands/patch.args.ts';
import post from './commands/post.ts';
import postArgs from './commands/post.args.ts';
import put from './commands/put.ts';
import putArgs from './commands/put.args.ts';
import seriesChangeDomain from './commands/series-change-domain.ts';
import seriesChangeDomainArgs from './commands/series-change-domain.args.ts';
import seriesDeleteArgs from './commands/series-delete.args.ts';
import seriesImport from './commands/series-import.ts';
import seriesImportArgs from './commands/series-import.args.ts';
import seriesExport from './commands/series-export.ts';
import seriesExportArgs from './commands/series-export.args.ts';
import seriesPackForJob from './commands/series-pack-for-job.ts';
import seriesPackForJobArgs from './commands/series-pack-for-job.args.ts';
import seriesSearch from './commands/series-search.ts';
import seriesSearchArgs from './commands/series-search.args.ts';
import seriesShow from './commands/series-show.ts';
import seriesShowArgs from './commands/series-show.args.ts';

interface CommandGroup {
  name: string;
  description: string;
  commands: [(parent: Command) => Command, CommandAction][];
  groups?: CommandGroup[];
}

const commandGroups: CommandGroup[] = [
  {
    name: 'api',
    description: 'Send requests to CIRCUS API',
    commands: [
      [getArgs, get],
      [postArgs, post],
      [putArgs, put],
      [patchArgs, patch]
    ]
  },
  {
    name: 'auth',
    description: 'Manage saved API connection settings',
    commands: [
      [authLoginArgs, authLogin],
      [authLogoutArgs, authLogout],
      [authStatusArgs, authStatus]
    ]
  },
  {
    name: 'case',
    description: 'Search, create, revise, tag, export and delete cases',
    commands: [
      [caseSearchArgs, caseSearch],
      [caseShowArgs, caseShow],
      [caseCreateArgs, caseCreate],
      [caseAddrevArgs, caseAddrev],
      [caseExportArgs, caseExport],
      [caseDeleteArgs, deleteResource('case')]
    ],
    groups: [
      {
        name: 'tag',
        description:
          'Change tags on up to 1000 cases without creating revisions',
        commands: [
          [caseTagArgs('add'), caseTag('add')],
          [caseTagArgs('remove'), caseTag('remove')],
          [caseTagArgs('clear'), caseTag('clear')]
        ]
      }
    ]
  },
  {
    name: 'job',
    description: 'Submit, monitor and manage plug-in jobs',
    commands: [
      [jobSearchArgs, jobSearch],
      [jobCreateArgs, jobCreate],
      [jobShowArgs, jobShow],
      [jobResultsArgs, jobResults],
      [jobAttachmentsArgs, jobAttachments],
      [jobExportArgs, jobExport],
      [jobWatchArgs, jobWatch],
      [jobQueueArgs, jobQueue],
      [jobCancelArgs, jobCancel]
    ]
  },
  {
    name: 'series',
    description: 'Search, import, export and manage DICOM series',
    commands: [
      [seriesSearchArgs, seriesSearch],
      [seriesShowArgs, seriesShow],
      [seriesImportArgs, seriesImport],
      [seriesExportArgs, seriesExport],
      [seriesPackForJobArgs, seriesPackForJob],
      [seriesChangeDomainArgs, seriesChangeDomain],
      [seriesDeleteArgs, deleteResource('series')]
    ]
  },
  {
    name: 'blob',
    description: 'Download and upload binary data',
    commands: [
      [blobGetArgs, blobGet],
      [blobPostArgs, blobPost]
    ]
  },
  {
    name: 'mylist',
    description: 'Manage My Lists and their items',
    commands: [
      [mylistListArgs, mylistList],
      [mylistShowArgs, mylistShow],
      [mylistCreateArgs, mylistCreate],
      [mylistRenameArgs, mylistRename],
      [mylistDeleteArgs, mylistDelete],
      [mylistItemsArgs('add'), mylistItems('add')],
      [mylistItemsArgs('remove'), mylistItems('remove')]
    ]
  }
];

const getVersion = () => {
  const packageJsonPath = path.join(import.meta.dirname, '../package.json');
  return JSON.parse(readFileSync(packageJsonPath, 'utf8')).version as string;
};

const configPath = getConfigPath();

const getFetch = (): AuthorizedFetch => {
  const connection = loadCliConnection(configPath);
  if (!connection) {
    throw new Error(
      `No saved connection found at ${configPath}. Run "circus-cli auth login" to save a connection.`
    );
  }
  const { endpoint, token } = connection;
  return createAuthorizedFetch(token, endpoint);
};

// A closed pipe can stop a search or a live log, but must not interrupt uploads.
const stopOnClosedPipe = new Set<CommandAction>([
  caseSearch,
  jobSearch,
  seriesSearch,
  jobWatch
]);

const prompts: Prompts = {
  confirm: (options, context) =>
    confirm(options, { ...context, output: process.stderr }),
  input: (options, context) =>
    input(options, { ...context, output: process.stderr }),
  password: (options, context) =>
    password(options, { ...context, output: process.stderr }),
  select: (options, context) =>
    select(options, { ...context, output: process.stderr })
};

const program = new Command();
program
  .name('circus-cli')
  .description('CLI for CIRCUS API Server')
  .version(getVersion())
  .configureHelp({
    styleTitle: str => styleText('cyan', str, { validateStream: false }),
    styleOptionTerm: str => styleText('bold', str, { validateStream: false }),
    styleCommandDescription: str =>
      styleText(['yellow', 'bold'], str, { validateStream: false })
  })
  .showHelpAfterError(
    `(Use ${styleText('yellow', '--help', { stream: process.stderr })} for additional information)`
  );

const registerGroup = (parent: Command, definition: CommandGroup) => {
  const { name, description, commands, groups } = definition;
  const group = parent.command(name).description(description);
  for (const [configureCommand, action] of commands) {
    configureCommand(group).action(async (...args) => {
      let stdoutError: Error | undefined;
      process.stdout.on('error', error => {
        stdoutError = error;
        if (error.code === 'EPIPE') {
          if (stopOnClosedPipe.has(action)) process.exit(0);
          return;
        }
        console.error(error.message);
        process.exitCode = 1;
      });
      try {
        await action({
          getFetch,
          configPath,
          prompts,
          isInputTTY: Boolean(process.stdin.isTTY)
        })(...args);
      } catch (err: any) {
        // A download pipeline also rejects with the same stdout error.
        if (err === stdoutError) return;
        if (err.name === 'ExitPromptError') {
          process.exitCode = 130;
          return;
        }
        console.error(styleText('bgRed', 'Error', { stream: process.stderr }));
        console.error(
          styleText('red', err.message, { stream: process.stderr })
        );
        process.exitCode = 1;
      }
    });
  }
  for (const child of groups ?? []) registerGroup(group, child);
};

for (const group of commandGroups) registerGroup(program, group);
await program.parseAsync();
