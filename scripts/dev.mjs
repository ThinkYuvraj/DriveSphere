import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

function startProcess(name, args) {
  const child = spawn(npxCmd, args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    env: process.env,
    shell: isWin,
  });

  child.stdout.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line) console.log(`[${name}] ${line}`);
    }
  });

  child.stderr.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line) console.error(`[${name}] ${line}`);
    }
  });

  return child;
}

const serverProc = startProcess('server', ['tsx', 'watch', 'server/src/index.ts']);
const clientProc = startProcess('client', ['vite', '--config', 'client/vite.config.ts']);

function shutdown(signal) {
  serverProc.kill(signal);
  clientProc.kill(signal);
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

serverProc.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`[server] exited with code ${code}`);
  }
});

clientProc.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`[client] exited with code ${code}`);
  }
});
