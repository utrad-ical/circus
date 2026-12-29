# CIRCUS

CIRCUS is an open-source, web-based platform for developing and evaluating computer-aided detection and diagnosis (CAD) software. Two applications share the same DICOM images.

- **CIRCUS DB** lets researchers annotate findings in 2D and 3D, record case and label attributes, and export datasets for training and testing algorithms.
- **CIRCUS CS** runs CAD plug-ins in Docker containers, displays their results and collects feedback from readers.

Both use **CIRCUS RS** to serve DICOM images and display them in the browser.

[User Guide](https://v2.circus-project.net/docs/users/data-structure) · [Administrator Guide](https://v2.circus-project.net/docs/admin/installation) · [Developer Guide](https://v2.circus-project.net/docs/dev)

## Installation

This repository tracks **CIRCUS 2.0 (alpha)**. Follow the [installation guide](https://v2.circus-project.net/docs/admin/installation) for a new installation or the [migration guide](https://v2.circus-project.net/docs/admin/migration-v2) to upgrade from 1.x.

The standard [Docker Compose configuration](./compose.yaml) runs four services on one host.

| Service      | Role                                                                          |
| ------------ | ----------------------------------------------------------------------------- |
| `web`        | Caddy serves the web UI and proxies `/api` and `/rs` to the API server.       |
| `api`        | Handles API requests, serves images through CIRCUS RS and schedules CAD jobs. |
| `job-runner` | Starts a separate Docker container for each CAD job.                          |
| `mongo`      | Stores series metadata, cases, jobs and settings in a MongoDB replica set.    |

Only `web` publishes a port on the host. See [Architecture](https://v2.circus-project.net/docs/admin/architecture) for data storage and [Job Runners](https://v2.circus-project.net/docs/admin/job-runners) for registering plug-ins or running CAD on other machines.

The Compose file is intentionally minimal. Configure [HTTPS, logging and backups](https://v2.circus-project.net/docs/admin/post-installation) for your site.

## Development

These instructions run MongoDB in Docker and the development servers on a Linux host. Install the following tools first.

- Docker Engine with Docker Compose
- Node.js (24.x starting at 24.19.0, or 26.4.0 and later)
- [pnpm](https://pnpm.io/installation) at the version pinned in [package.json](./package.json)

```bash
git clone https://github.com/utrad-ical/circus.git
cd circus
pnpm install
```

Run the commands below from the repository root.

### Configure the development environment

Create a writable directory for development data outside the repository. Create `.env` at the repository root, replacing the example directory with its absolute path.

```dotenv
COMPOSE_FILE=compose.yaml:compose.dev.yaml
CIRCUS_TAG=dev
CIRCUS_DATA_DIR=/home/alex/circus-data
CIRCUS_HTTP_PORT=127.0.0.1:8081
CIRCUS_RUNNER_TOKEN=
CIRCUS_MONGO_TEST_URL=mongodb://127.0.0.1:27017/circus-api-test?directConnection=true
```

Generate a secret with `openssl rand -hex 32` and paste it after `CIRCUS_RUNNER_TOKEN=`. The API and the job runner share this secret. Compose requires it even when starting only MongoDB.

The [development override](./compose.dev.yaml) exposes MongoDB on `127.0.0.1:27017`. The replica set advertises the Docker hostname `mongo`, so clients on the host use `directConnection=true`.

Create `circus.config.mjs` at the repository root to connect the API and admin CLI to this database and use the same data directory as Compose.

```js
const dir = process.env.CIRCUS_DATA_DIR;

export default {
  database: {
    options: {
      mongoUrl: 'mongodb://127.0.0.1:27017/circus-api?directConnection=true'
    }
  },
  dicomFileRepository: { options: { dataDir: `${dir}/dicom` } },
  blobStorage: { options: { dataDir: `${dir}/labels` } },
  apiServer: {
    options: {
      pluginResultsPath: `${dir}/plugin-results`,
      pluginCachePath: `${dir}/plugin-cache`
    }
  }
};
```

CIRCUS merges these settings with the [API defaults](./packages/circus-api/src/config/default.ts). Set `CIRCUS_CONFIG` to load a specific file. See the [configuration loader](./packages/circus-lib/src/config/README.md) for file names and precedence.

### Start the development servers

```bash
docker compose up -d --wait mongo
pnpm circus db migrate
pnpm dev
```

Open [http://localhost:8081/](http://localhost:8081/). On a new development database, the initial user ID and password are both `circus`.

`pnpm dev` starts the API on port 8080 and the Vite web server on port 8081. Vite forwards API and image requests, including WebSocket connections, to the API server. To change the ports, run `PORT=18080 CIRCUS_PORT=18081 DEV_PROXY=http://localhost:18080 pnpm dev`.

Run `pnpm circus db migrate` again when a change requires a newer database revision. Use `pnpm circus db check` to check the stored data.

### Run CAD plug-ins locally (optional)

`pnpm dev` skips the job runner until you configure it. Copy [runner.example.yaml](./packages/circus-job-runner/runner.example.yaml) to `packages/circus-job-runner/runner.yaml`. Keep `id: local`, set `workDir` to a writable absolute path and list the CAD images installed on your Docker host.

Restart `pnpm dev`. The runner listens on `127.0.0.1:8082`. Check **Administration → Job Runners**, then [register the plug-in](https://v2.circus-project.net/docs/admin/job-runners#registering-a-plug-in) under **CAD Plug-ins**.

### Tests and code checks

**Use a separate, disposable database for `CIRCUS_MONGO_TEST_URL`.** Tests clear data in this database. Keep MongoDB running and prepare the Docker images used by the tests.

```bash
docker pull circuscad/dicom_utility:2.0.0-beta3
node packages/circus-job-runner/test/docker/build.js
pnpm test
```

Run `pnpm lint-format`, `pnpm lint` and `pnpm typecheck` for the static checks. Use `pnpm format` to apply formatting. The [Playwright end-to-end tests](./packages/e2e/README.md) run separately.

### Builds

`pnpm build` builds the web UI, CLI and libraries. The API and job runner execute their TypeScript sources directly.

Both `pnpm dev` and `pnpm build` compile the viewer's WebAssembly module. If you edit [mpr.ts](./packages/circus-rs/assembly/mpr.ts) while the dev server is running, recompile it with `node packages/circus-rs/assembly/build.ts`.

To test the container images built from the checkout, stop `pnpm dev` and run `docker compose up -d --build` with the development settings above. The containers use the same database and data directory. The runner in Compose uses its own [configuration mount](./compose.yaml).

## Packages

| Package                                                         | Purpose                                                                                                        |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [circus-api](./packages/circus-api)                             | API server, job scheduling and the [admin CLI](https://v2.circus-project.net/docs/admin/admin-cli) (`circus`)  |
| [circus-api-schema](./packages/circus-api-schema)               | Shared Zod schemas, types and search query language                                                            |
| [circus-cli](./packages/circus-cli)                             | [Command-line client](https://v2.circus-project.net/docs/users/circus-cli) for the same API used by the web UI |
| [circus-job-runner](./packages/circus-job-runner)               | Standalone service that executes CAD plug-ins                                                                  |
| [circus-web-ui](./packages/circus-web-ui)                       | React web application                                                                                          |
| [circus-rs](./packages/circus-rs)                               | DICOM image server, browser viewer and [standalone demo](./packages/circus-rs/README.md#demo)                  |
| [circus-ui-kit](./packages/circus-ui-kit)                       | React components for viewers and CAD result displays                                                           |
| [circus-icons](./packages/circus-icons)                         | SVG icons used by CIRCUS                                                                                       |
| [circus-lib](./packages/circus-lib)                             | Shared utilities and server configuration                                                                      |
| [create-circus-cad-plugin](./packages/create-circus-cad-plugin) | Starter template for [developing CAD plug-ins](https://v2.circus-project.net/docs/dev/cs/build)                |
| [e2e](./packages/e2e)                                           | Browser tests for the web UI                                                                                   |

## Versioning

`circus-api`, `circus-api-schema`, `circus-cli`, `circus-job-runner` and `circus-web-ui` share a version number. Other packages are versioned independently.

The [release workflow](./.github/workflows/publish-docker-image.yml) publishes the API, web and job runner images to GHCR and attaches `api-reference.json` to the GitHub release. To generate the public API reference locally, run `pnpm --filter @utrad-ical/circus-api run api-reference`.

Use `pnpm publish` when publishing a workspace package to npm so that the package includes the root `LICENSE` file.

## License

CIRCUS is released under the [MIT License](./LICENSE). Third-party code and assets retain their own licenses. See the notices for [CIRCUS RS](./packages/circus-rs/NOTICE.md) and the [web UI](./packages/circus-web-ui/NOTICE.md).

The MIT License does not cover the DICOM test images. See the [LIDC-IDRI attribution](./packages/circus-rs/test-data/test-dicom/LICENSE.md) for the two images from that collection.
