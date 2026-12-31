import { writeApiResponse } from '../utils/output.ts';
import * as jsyaml from 'js-yaml';
import JSON5 from 'json5';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { fetchWithSpinner } from '../utils/createAuthorizedFetch.ts';
import type { CommandAction } from './CommandAction.ts';

interface Options {
  bin?: boolean;
  yaml?: boolean;
}

export type WriteMethod = 'POST' | 'PUT' | 'PATCH';

const action =
  (method: WriteMethod): CommandAction =>
  ({ getFetch }) => {
    return async (resource: string, { bin, yaml }: Options) => {
      const fetch = getFetch();

      const body = await (async () => {
        if (bin) {
          return Readable.toWeb(process.stdin) as ReadableStream<Uint8Array>;
        } else {
          const inputStr = await text(process.stdin);
          const data = yaml ? jsyaml.load(inputStr) : JSON5.parse(inputStr);
          return JSON.stringify(data);
        }
      })();

      const contentType = bin ? 'application/octet-stream' : 'application/json';

      const res = await fetchWithSpinner(
        fetch,
        `${method} ${resource}`,
        resource,
        {
          method,
          expect: 'any',
          headers: { 'Content-Type': contentType },
          body,
          // Required when the body is a stream
          duplex: 'half'
        }
      );

      console.error(
        `Request finished successfully. Status: ${res.status} ${res.statusText}`
      );
      await writeApiResponse(res);
    };
  };

export default action;
