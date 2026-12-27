# CIRCUS CLI

Use `circus-cli` to import DICOM files, search series and export annotated cases from the command line. Commands run with your CIRCUS account's permissions.

## Connect to CIRCUS

Open **Tool → Access Tokens** in the web UI and [create a permanent access token](https://v2.circus-project.net/docs/admin/access-token#via-web-ui). Run `circus-cli auth login` and enter your API endpoint (for example, `https://circus.example.org/api/`) and token when prompted.

```bash
circus-cli auth status
circus-cli series search 'modality:CT'
circus-cli case export --help
```

For scripts, set `CIRCUS_API_ENDPOINT` and `CIRCUS_API_TOKEN`. See the [CLI guide](https://v2.circus-project.net/docs/users/circus-cli) for more examples.

## Build from source

After [setting up the repository](https://github.com/utrad-ical/circus#development), run these commands from its root.

```bash
pnpm --filter @utrad-ical/circus-cli build
node packages/circus-cli/dist/index.js --help
```
