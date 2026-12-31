import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { text } from 'node:stream/consumers';
import { finished } from 'node:stream/promises';

export const waitForExit = async (child: ChildProcess, name: string) => {
  const [code, signal] = await once(child, 'close');
  if (signal) throw new Error(`${name} terminated by ${signal}.`);
  if (code !== 0) throw new Error(`${name} exited with code ${code}.`);
};

export const runFilter = async (
  command: string,
  input: string,
  caseId: string
) => {
  const child = spawn(command, {
    shell: true,
    env: { ...process.env, CIRCUS_CASE_ID: caseId },
    stdio: ['pipe', 'pipe', 'inherit']
  });
  // A filter may finish without reading all of stdin. Check its exit status and output.
  const sent = finished(child.stdin, { readable: false }).catch(err => {
    if (err.code !== 'EPIPE') throw err;
  });
  child.stdin.end(input);
  const [output] = await Promise.all([
    text(child.stdout),
    waitForExit(child, 'Filter'),
    sent
  ]);
  return output;
};
