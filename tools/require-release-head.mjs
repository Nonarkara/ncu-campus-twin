import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', timeout: 20_000 }).trim();
assert.equal(git('status', '--porcelain'), '', 'Deploy from a clean checkout');
const head = git('rev-parse', 'HEAD');
const remoteMain = git('ls-remote', '--exit-code', 'origin', 'refs/heads/main').split(/\s+/)[0];
assert.equal(head, remoteMain, 'Deploy from the current merged origin/main commit');
console.log(`Release checkout matches origin/main at ${head}`);
