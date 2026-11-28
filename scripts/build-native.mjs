import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

if (process.platform !== 'win32')
  throw new Error('The desktop host helper must be built on Windows.');
const root = resolve(import.meta.dirname, '..');
await mkdir(join(root, 'out/native'), { recursive: true });
const compiler = join(
  process.env.WINDIR || 'C:/Windows',
  'Microsoft.NET/Framework64/v4.0.30319/csc.exe',
);
execFileSync(
  compiler,
  [
    '/nologo',
    '/optimize+',
    '/platform:x64',
    '/target:exe',
    `/out:${join(root, 'out/native/DesktopDock.exe')}`,
    join(root, 'src/native/DesktopDock.cs'),
  ],
  { stdio: 'inherit', windowsHide: true },
);
