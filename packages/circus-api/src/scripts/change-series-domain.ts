import { InvalidArgumentError, type Command } from 'commander';
import inquirer from 'inquirer';
import { BSON } from 'mongodb';
import { HTTPException } from 'hono/http-exception';
import {
  compileSearchQuery,
  parseSearchQuery,
  SearchConditionError,
  SearchQueryError,
  seriesSearchFields
} from '@utrad-ical/circus-api-schema/searchQuery';
import { changeSeriesDomain, planDomainChange } from '../changeSeriesDomain.ts';
import type { TransactionManager } from '../interface.ts';
import { runCommand, type CommandService } from './Command.ts';

interface Options {
  condition: string;
  to: string;
}

export const configure = (program: Command) =>
  program
    .command('change-domain')
    .description('Move matching series to another domain after confirmation.')
    .argument('<condition>', 'search condition as in circus-cli series search')
    .requiredOption('--to <domain>', 'destination domain')
    .allowUnknownOption() // A negated search can start with "-".
    .addHelpText(
      'after',
      "\nExample: circus series change-domain 'domain:default modality:CT' --to research"
    )
    .action((condition: string, { to }: Options) =>
      runCommand(command, { condition, to })
    );

export const command: CommandService<
  { transactionManager: TransactionManager },
  Options
> =
  async (_, { transactionManager }) =>
  async ({ condition, to }) => {
    try {
      const query = parseSearchQuery(condition);
      if (!query)
        throw new InvalidArgumentError('Specify a series search condition.');
      const filter = BSON.EJSON.deserialize(
        compileSearchQuery(query, seriesSearchFields)
      );
      const preview = await transactionManager.withTransaction(models =>
        planDomainChange(models, filter, to)
      );
      console.log('Target domain:', to);
      console.log('Series to move:', preview.moving.size);
      if (!preview.moving.size) return;
      console.log('Affected cases:', preview.cases.size);
      console.log('Affected jobs:', preview.jobs.size);
      const { proceed } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'proceed',
          message: 'Proceed?',
          default: false
        }
      ]);
      if (!proceed) return;
      await transactionManager.withTransaction(models =>
        changeSeriesDomain(models, filter, to, preview)
      );
      console.log('Series moved:', preview.moving.size);
    } catch (err) {
      if (
        err instanceof HTTPException ||
        err instanceof SearchQueryError ||
        err instanceof SearchConditionError
      )
        throw new InvalidArgumentError(err.message);
      throw err;
    }
  };
command.dependencies = ['transactionManager'];
