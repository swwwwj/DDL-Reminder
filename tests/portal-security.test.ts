import { describe, expect, it, vi } from 'vitest';
vi.mock('electron', () => ({ BrowserWindow: class {}, session: {} }));
import { isAllowedNavigation, validateSourceUrl } from '../src/main/portal';

describe('portal boundaries', () => {
  it('permits only the school portal and explicit identity provider', () => {
    expect(isAllowedNavigation('https://cslabcg.whu.edu.cn/')).toBe(true);
    expect(isAllowedNavigation('https://cas.whu.edu.cn/authserver/login')).toBe(true);
  });
  it.each([
    'http://cslabcg.whu.edu.cn/',
    'https://cslabcg.whu.edu.cn.evil.example/',
    'https://evil.example/',
    'file:///C:/Windows/',
    'https://cslabcg.whu.edu.cn:8443/',
    'https://user:secret@cslabcg.whu.edu.cn/',
  ])('rejects unsafe navigation to %s', (url) => {
    expect(isAllowedNavigation(url)).toBe(false);
  });
  it('does not persist login tickets or a CAS endpoint as a task source', () => {
    expect(() => validateSourceUrl('https://cslabcg.whu.edu.cn/?ticket=secret')).toThrow(/凭据/);
    expect(() => validateSourceUrl('https://cas.whu.edu.cn/authserver/login')).toThrow(/希冀/);
  });
});
