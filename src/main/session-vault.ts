import { safeStorage, type Session } from 'electron';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { z } from 'zod';

const cookieSchema = z.object({
  name: z.string(),
  value: z.string(),
  domain: z.string(),
  path: z.string(),
  secure: z.boolean(),
  httpOnly: z.boolean(),
  expirationDate: z.number().optional(),
  sameSite: z.enum(['unspecified', 'no_restriction', 'lax', 'strict']),
});

/** Windows-protected session persistence. No plaintext credentials or portable exports. */
export class SessionVault {
  private writes: Promise<void> = Promise.resolve();
  constructor(private readonly file: string) {}

  async restore(session: Session): Promise<void> {
    if (!safeStorage.isEncryptionAvailable()) return;
    let encrypted: Buffer;
    try {
      encrypted = await readFile(this.file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    try {
      const cookies = z.array(cookieSchema).parse(JSON.parse(safeStorage.decryptString(encrypted)));
      for (const cookie of cookies) {
        if (!/(^|\.)whu\.edu\.cn$/.test(cookie.domain)) continue;
        if (cookie.expirationDate && cookie.expirationDate <= Date.now() / 1000) continue;
        await session.cookies.set({
          ...cookie,
          url: `https://${cookie.domain.replace(/^\./, '')}${cookie.path}`,
        });
      }
    } catch {
      // An invalid vault must not prevent manual login or expose decrypted content.
      console.error('School session could not be restored; a new login is required.');
    }
  }

  save(session: Session): Promise<void> {
    const result = this.writes.then(() => this.write(session));
    this.writes = result.catch(() => undefined);
    return result;
  }

  private async write(session: Session): Promise<void> {
    if (!safeStorage.isEncryptionAvailable()) return;
    const cookies = await session.cookies.get({});
    const schoolCookies = cookies.filter((cookie) =>
      /(^|\.)whu\.edu\.cn$/.test(cookie.domain ?? ''),
    );
    const encrypted = safeStorage.encryptString(JSON.stringify(schoolCookies));
    await writeFile(`${this.file}.tmp`, encrypted, { mode: 0o600 });
    await rename(`${this.file}.tmp`, this.file);
    await session.cookies.flushStore();
  }
}
