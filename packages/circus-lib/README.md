# CIRCUS Lib

Shared Node.js utilities for CIRCUS services, including configuration, DICOM file access and structured logging.

## Usage

Write a JSON log entry to standard output.

```ts
import { createStdoutLogger } from '@utrad-ical/circus-lib';

const logger = createStdoutLogger('example');
logger.info({ count: 3 }, 'Imported series');
```

See the [configuration guide](https://github.com/utrad-ical/circus/tree/master/packages/circus-lib/src/config) for the `@utrad-ical/circus-lib/config` module.

## Build from source

Run `pnpm --filter @utrad-ical/circus-lib build` from the [repository root](https://github.com/utrad-ical/circus#development).
