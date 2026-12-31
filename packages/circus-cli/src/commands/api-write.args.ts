import { type Command, Option } from 'commander';
import formatHelp from '../utils/formatHelp.ts';
import type { WriteMethod } from './api-write.ts';

const examples = {
  POST: `echo '{"name":"Favorites","resourceType":"series","public":false}' | circus-cli api post mylists`,
  PUT: 'printf abc | circus-cli api put --bin blob/a9993e364706816aba3e25717850c26c9cd0d89d',
  PATCH: `echo '{"name":"Training"}' | circus-cli api patch mylists/shsez5qf`
};

export default (method: WriteMethod) => (program: Command) =>
  program
    .command(method.toLowerCase())
    .description(`Send a ${method} request to the CIRCUS API`)
    .argument('<resource>', 'API resource URL')
    .option('-b, --bin', 'send binary data as application/octet-stream')
    .addOption(
      new Option('-y, --yaml', 'read YAML and send JSON').conflicts('bin')
    )
    .addHelpText(
      'after',
      formatHelp`
        Read the request body from stdin and write the response body to stdout.
        By default, input is parsed as JSON or JSON5 and sent as JSON.

        Examples:
          ${examples[method]}
      `
    );
