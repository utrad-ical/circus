# CIRCUS RS

CIRCUS RS serves DICOM series over HTTP and WebSocket and displays them in an interactive browser viewer. The browser library includes multiplanar reconstruction, annotations and tools for exploring and editing images. The Node.js server is available from `@utrad-ical/circus-rs/server`.

## Browser viewer

Give the container a width and height. Pass an [image source](https://v2.circus-project.net/docs/dev/rs/concepts) to display a series and drag to page through it.

```ts
import {
  Composition,
  PagerTool,
  Viewer,
  type ImageSource
} from '@utrad-ical/circus-rs';
import '@utrad-ical/circus-rs/circus-rs.css';

export const mountViewer = (container: HTMLDivElement, source: ImageSource) => {
  const viewer = new Viewer(container);
  viewer.setComposition(new Composition(source));
  viewer.setActiveTool(new PagerTool());
  return () => viewer.dispose();
};
```

Call the returned function when removing the viewer. The [demo examples](https://github.com/utrad-ical/circus/blob/master/packages/circus-rs/demo/examples.js) show how to load a series and add tools.

## Demo

The standalone RS server does not load the repository's `.env` file. If you followed the [development setup](https://github.com/utrad-ical/circus#development), export the same `CIRCUS_DATA_DIR` value in your shell before running `demo` or `start` from the repository root.

```bash
export CIRCUS_DATA_DIR=/home/alex/circus-data
pnpm --filter @utrad-ical/circus-rs demo
```

Open [http://localhost:8082/](http://localhost:8082/), enter a Series Instance UID, choose an example and click **Run**. Leave **Server** blank to use the local RS server that the demo starts on port 3000.

If the local job runner already uses port 8082, prefix the command with `RS_DEMO_PORT=18082` and open port 18082 instead.

To run the RS server alone, use `pnpm --filter @utrad-ical/circus-rs start`. The standalone server listens on all interfaces with authentication disabled by default. Use test data on an isolated network.

## Build from source

Run `pnpm --filter @utrad-ical/circus-rs build` from the repository root to compile the WebAssembly module and build the browser and server libraries.
