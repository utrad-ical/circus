import type { Command } from 'commander';
import { collect } from '../utils/commander-utils.ts';
import formatHelp from '../utils/formatHelp.ts';

export default (program: Command) => {
  return program
    .command('get')
    .description('Fetch resource from CIRCUS API')
    .argument('<resource>', 'resource to fetch (URL)')
    .option('-n, --no-pretty', 'disable JSON pretty-print even on TTY')
    .option(
      '-q, --query <key=value>',
      'add a query parameter (repeat for more parameters)',
      collect
    )
    .addHelpText(
      'after',
      formatHelp`
        This command makes a GET request to CIRCUS API Server.
        Output is written to stdout.

        The "-q (--query)" option can be used to add query parameters to the API.
        The value after the "=" sign will be url-encoded.
        This option can be used multiple times.

        Hint:
          Use jq to format or select parts of the response.

        Examples:
          # Fetch current user's preferences
          circus-cli api get preferences

          # Fetch a case and pick the latest revision's creator using jq
          circus-cli api get cases/a2b4c6e8f | jq .revisions[-1].creator

          # List IDs of resources (series, case, job) in a mylist
          circus-cli api get mylists/shsez5qf | jq -r .resourceIds[]

          # Perform search (get the most recently uploaded series of a male patient)
          circus-cli api get series \
            -q 'filter={"patientInfo.sex":"M"}' \
            -q 'sort={"createdAt":-1}' \
            -q limit=1
        `
    );
};
