# CIRCUS Job Runner

A job runner receives CAD jobs from the CIRCUS API, runs each plug-in in a Docker container and returns logs and results. It can run on the API host or on a separate machine.

See [Job Runners](https://v2.circus-project.net/docs/admin/job-runners) for configuration and plug-in registration.

## Development

Follow the [development setup](../../README.md#development) to set `CIRCUS_RUNNER_TOKEN`. Copy [runner.example.yaml](./runner.example.yaml) to `runner.yaml` in this directory. Keep `id: local`, set `workDir` to a writable absolute path and list the plug-in images available on the Docker host.

Run `pnpm dev` from the repository root to start the runner on `127.0.0.1:8082` alongside the API and web UI.

## Build

Build the runner image from the repository root.

```bash
docker build --target job-runner -t circus-job-runner:dev .
```
