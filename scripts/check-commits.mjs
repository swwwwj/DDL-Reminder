import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const pattern =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9/-]+\))?!?: .{1,72}$/;
const [mode, value] = process.argv.slice(2);
const messages =
  mode === '--file'
    ? [readFileSync(value, 'utf8').split('\n')[0]]
    : execFileSync(
        'git',
        ['log', '--no-merges', '--format=%s', mode === '--range' ? value : '-1'],
        { encoding: 'utf8' },
      )
        .trim()
        .split('\n');
const invalid = messages.filter((message) => !pattern.test(message));
if (invalid.length) {
  console.error(
    'Commit titles must use Conventional Commits and a description of at most 72 characters.',
  );
  console.error(invalid.join('\n'));
  process.exitCode = 1;
}
