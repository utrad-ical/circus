# CIRCUS API

The API server manages series, cases and CAD jobs for CIRCUS DB and CS. It serves DICOM images through CIRCUS RS and schedules jobs on configured job runners.

## Development

Follow the [development setup](https://github.com/utrad-ical/circus#development) to configure MongoDB and storage. Run the API alone from the repository root.

```bash
pnpm --filter @utrad-ical/circus-api dev
```

Node.js runs the TypeScript source directly. Use `pnpm circus --help` for the [administrator CLI](https://v2.circus-project.net/docs/admin/admin-cli).

To generate the [public API reference](https://v2.circus-project.net/docs/dev/api-intro) as `packages/circus-api/api-reference.json`, run `pnpm --filter @utrad-ical/circus-api run api-reference`.
