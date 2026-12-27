# CIRCUS API schemas

The API, web UI and CLI share Zod schemas, TypeScript types and a parser for [search conditions](https://v2.circus-project.net/docs/users/search-conditions).

## Usage

Compile a series search into a filter for the API.

```ts
import {
  compileSearchQuery,
  parseSearchQuery,
  seriesSearchFields
} from '@utrad-ical/circus-api-schema/searchQuery';

const filter = compileSearchQuery(
  parseSearchQuery('modality:CT'),
  seriesSearchFields
);
// { modality: 'CT' }
```

Workspace packages import the TypeScript source directly. Run `pnpm --filter @utrad-ical/circus-api-schema typecheck` from the repository root to check the schemas.
