import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { initialState, stateSchema, type AppState } from '../shared/model';

/** Single-process, serialized, atomic file replacement with a last-good backup. */
export class Store {
  state: AppState = initialState();
  private pending: Promise<void> = Promise.resolve();
  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      this.state = stateSchema.parse(JSON.parse(await readFile(this.file, 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      try {
        this.state = stateSchema.parse(JSON.parse(await readFile(`${this.file}.bak`, 'utf8')));
        await copyFile(this.file, `${this.file}.corrupt-${Date.now()}`);
        await copyFile(`${this.file}.bak`, this.file);
      } catch {
        throw new Error('本地数据无法读取。原文件已保留，请从备份恢复，避免覆盖现有任务。');
      }
    }
  }

  save(): Promise<void> {
    const snapshot = JSON.stringify(stateSchema.parse(this.state), null, 2);
    const write = async () => {
      await mkdir(dirname(this.file), { recursive: true });
      await writeFile(`${this.file}.tmp`, snapshot, { encoding: 'utf8', mode: 0o600 });
      try {
        await copyFile(this.file, `${this.file}.bak`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      await rename(`${this.file}.tmp`, this.file);
    };
    this.pending = this.pending.then(write, write);
    return this.pending;
  }
}
