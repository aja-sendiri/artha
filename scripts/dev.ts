import { resolve } from 'node:path';

interface ProcessSpec {
  readonly name: string;
  readonly cwd: string;
  readonly cmd: readonly string[];
  readonly color: string;
}

const RESET = '\x1b[0m';
const ROOT = resolve(import.meta.dir, '..');

const PROCESSES: readonly ProcessSpec[] = [
  {
    name: 'api',
    cwd: resolve(ROOT, 'backend'),
    cmd: ['bun', 'run', 'dev'],
    color: '\x1b[38;2;147;197;253m',
  },
  {
    name: 'worker',
    cwd: resolve(ROOT, 'backend'),
    cmd: ['bun', 'run', 'worker'],
    color: '\x1b[38;2;196;181;253m',
  },
  {
    name: 'web',
    cwd: resolve(ROOT, 'frontend'),
    cmd: ['bun', 'run', 'dev'],
    color: '\x1b[38;2;253;186;116m',
  },
];

const LABEL_WIDTH = Math.max(...PROCESSES.map((spec) => spec.name.length));

async function pipeStream(
  stream: ReadableStream<Uint8Array> | null,
  prefix: string,
  target: NodeJS.WriteStream,
): Promise<void> {
  if (stream === null) return;
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        target.write(`${prefix} ${line}\n`);
      }
    }
    buffer += decoder.decode();
    if (buffer.length > 0) {
      target.write(`${prefix} ${buffer}\n`);
    }
  } finally {
    reader.releaseLock();
  }
}

const children: Bun.Subprocess[] = [];
let shuttingDown = false;

function stopAll(signal: NodeJS.Signals = 'SIGTERM'): void {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    try {
      child.kill(signal);
    } catch {
    }
  }
}

process.on('SIGINT', () => {
  stopAll('SIGINT');
});
process.on('SIGTERM', () => {
  stopAll('SIGTERM');
});

const exitPromises: Promise<number>[] = [];

for (const spec of PROCESSES) {
  const paddedName = spec.name.padEnd(LABEL_WIDTH);
  const prefix = `${spec.color}[${paddedName}]${RESET}`;
  const child = Bun.spawn([...spec.cmd], {
    cwd: spec.cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    stdin: 'ignore',
    env: {
      ...process.env,
      FORCE_COLOR: '1',
    },
  });
  children.push(child);
  void pipeStream(child.stdout, prefix, process.stdout);
  void pipeStream(child.stderr, prefix, process.stderr);
  exitPromises.push(
    child.exited.then((code) => {
      if (!shuttingDown) {
        process.stderr.write(`${prefix} exited with code ${code}\n`);
        stopAll('SIGTERM');
      }
      return code;
    }),
  );
}

const codes = await Promise.all(exitPromises);
const nonZero = codes.find((code) => code !== 0);
process.exit(nonZero ?? 0);
