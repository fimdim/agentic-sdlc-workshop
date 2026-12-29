// Runs the workshop's own read-only scripts (doctor, tracker) in a child process, so the extension never blocks.
// It uses the node on PATH: inside the Copilot app, process.execPath is the app, not Node.js.

import { execFile } from 'node:child_process';

export function runNodeScript(root) {
  return (args) =>
    new Promise((resolve) => {
      execFile(
        'node',
        args,
        {
          cwd: root,
          timeout: 60000,
          maxBuffer: 16 * 1024 * 1024,
          windowsHide: true,
          env: { ...process.env, GH_NO_UPDATE_NOTIFIER: '1', GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
        },
        (error, stdout, stderr) => {
          if (error?.code === 'ENOENT') {
            resolve({ code: 127, stdout: '', stderr: 'Node.js was not found on PATH. Install Node.js 24 and reopen the canvas.' });
            return;
          }
          const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
          resolve({ code, stdout: String(stdout), stderr: String(stderr || (error && code === 1 ? error.message : '')) });
        },
      );
    });
}
