import { describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Session } from 'electron';
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from(text),
  },
}));
import { SessionVault } from '../src/main/session-vault';

describe('session persistence queue', () => {
  it('serializes concurrent writes to the same atomic replacement file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'ddl-session-test-'));
    const file = join(directory, 'vault.bin');
    let inFlight = 0;
    let maxInFlight = 0;
    let revision = 0;
    const session = {
      cookies: {
        get: async () => {
          inFlight++;
          maxInFlight = Math.max(maxInFlight, inFlight);
          await new Promise((resolve) => setImmediate(resolve));
          inFlight--;
          return [{ name: 'fixture', value: String(++revision), domain: 'cslabcg.whu.edu.cn' }];
        },
        flushStore: async () => undefined,
      },
    } as unknown as Session;
    const vault = new SessionVault(file);
    await Promise.all(Array.from({ length: 20 }, () => vault.save(session)));
    expect(maxInFlight).toBe(1);
    expect(JSON.parse(await readFile(file, 'utf8'))[0].value).toBe('20');
  });
});
