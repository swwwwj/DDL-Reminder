import { spawnSync } from 'node:child_process';

// Source archives are also supported; they have no Git metadata.
if (spawnSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' }).status === 0) {
  const result = spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'inherit' });
  if (result.status !== 0) process.exitCode = 1;
}
