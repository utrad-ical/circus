# CIRCUS Web UI

The React application for [CIRCUS DB and CS](https://v2.circus-project.net/docs/users/data-structure) lets users browse DICOM series, annotate cases and review CAD results.

## Development

Follow the [development setup](https://github.com/utrad-ical/circus#development) and run `pnpm dev` from the repository root. Open [http://localhost:8081/](http://localhost:8081/). Vite proxies `/api` and `/rs` to the API server on port 8080.

## Build

Run the following command from the repository root to build the static site in `packages/circus-web-ui/dist/`.

```bash
pnpm --filter @utrad-ical/circus-web-ui build
```
