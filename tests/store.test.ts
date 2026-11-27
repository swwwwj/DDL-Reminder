import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { Store } from '../src/main/store';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
async function createStore() {
  const directory = await mkdtemp(join(tmpdir(), 'ddl-store-test-'));
  directories.push(directory);
  return { file: join(directory, 'state.json'), store: new Store(join(directory, 'state.json')) };
}
describe('durable local storage', () => {
  it('serializes concurrent saves and reloads the most recent state', async () => {
    const { file, store } = await createStore();
    await store.load();
    store.state.preferences.opacity = 0.8;
    const first = store.save();
    store.state.preferences.opacity = 0.9;
    const second = store.save();
    await Promise.all([first, second]);
    const next = new Store(file);
    await next.load();
    expect(next.state.preferences.opacity).toBe(0.9);
    expect(JSON.parse(await readFile(`${file}.bak`, 'utf8')).preferences.opacity).toBe(0.8);
  });
  it('recovers the previous valid version if the current file is corrupt', async () => {
    const { file, store } = await createStore();
    await store.save();
    store.state.preferences.opacity = 0.8;
    await store.save();
    await writeFile(file, '{broken');
    const next = new Store(file);
    await next.load();
    expect(next.state.preferences.opacity).toBe(0.94);
  });
  it('refuses to overwrite corrupt data when no valid backup exists', async () => {
    const { file, store } = await createStore();
    await writeFile(file, '{broken');
    await expect(store.load()).rejects.toThrow(/原文件已保留/);
    expect(await readFile(file, 'utf8')).toBe('{broken');
  });
});
