import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { waitForExit } from './exec.ts';
import fileExists from './fileExists.ts';

/**
 * Launch an editor for the given text.
 * @param original - The text to edit.
 * @returns The text after editing.
 */
const launchEditor = async (
  original: string,
  ext: string = 'txt'
): Promise<string> => {
  const editor =
    process.env.VISUAL ??
    process.env.EDITOR ??
    (os.platform() === 'win32' ? 'notepad' : 'vi');
  // A new directory only the user can access (0700) keeps the content private
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'circus-cli-'));
  const tempFile = path.join(tempDir, `edit.${ext}`);
  try {
    await fs.writeFile(tempFile, original, { encoding: 'utf8', mode: 0o600 });
    // Keep commands like "code --wait" and Windows .cmd launchers working.
    // Pass literal paths through the environment so the shell treats each as one argument.
    const arg = (name: string) =>
      process.platform === 'win32' ? `"%${name}%"` : `"$${name}"`;
    const command =
      path.isAbsolute(editor) && (await fileExists(editor))
        ? arg('CIRCUS_EDITOR')
        : editor;
    const child = spawn(`${command} ${arg('CIRCUS_EDIT_FILE')}`, {
      stdio: ['inherit', process.stderr, process.stderr],
      shell: true,
      env: { ...process.env, CIRCUS_EDITOR: editor, CIRCUS_EDIT_FILE: tempFile }
    });
    await waitForExit(child, 'Editor');
    const result = await fs.readFile(tempFile, 'utf8');
    return result;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
};

export default launchEditor;
