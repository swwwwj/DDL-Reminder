import { app, BrowserWindow, session } from 'electron';
import { join } from 'node:path';
import {
  sourceInputSchema,
  type Candidate,
  type PortalCourse,
  type SyncProgress,
} from '../shared/model';
import { parseSnapshot } from './parser';
import { discoverCourses, scanCourse } from './account-scan';
import { SessionVault } from './session-vault';
import { classifySubmissionRows } from '../shared/submission';
import { probeSession } from './session-probe.mjs';

export const PORTAL = 'https://cslabcg.whu.edu.cn/';
const PORTAL_HOST = new URL(PORTAL).hostname;
const ALLOWED_HOSTS = new Set([PORTAL_HOST, 'cas.whu.edu.cn']);

export function isAllowedNavigation(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      ALLOWED_HOSTS.has(url.hostname) &&
      (!url.port || url.port === '443')
    );
  } catch {
    return false;
  }
}

export function validateSourceUrl(value: string): string {
  const url = new URL(sourceInputSchema.shape.url.parse(value));
  if (url.hostname !== PORTAL_HOST || (url.port && url.port !== '443'))
    throw new Error('目前仅支持武汉大学希冀平台的 HTTPS 页面。');
  if (
    [...url.searchParams.keys()].some((key) =>
      /password|passwd|token|ticket|session|authorization/i.test(key),
    )
  )
    throw new Error('请添加登录后的课程页面，不要添加带登录凭据的链接。');
  url.hash = '';
  return url.href;
}

function createPortalWindow(visible: boolean): BrowserWindow {
  const portalSession = session.fromPartition('persist:whu-portal');
  portalSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  portalSession.setPermissionCheckHandler(() => false);
  const win = new BrowserWindow({
    width: 1120,
    height: 780,
    show: visible,
    title: '希冀 · 网页连接',
    autoHideMenuBar: true,
    webPreferences: {
      partition: 'persist:whu-portal',
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
      webSecurity: true,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedNavigation(url)) void win.loadURL(url).catch(() => undefined);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) event.preventDefault();
  });
  win.webContents.on('will-redirect', (event, url) => {
    if (!isAllowedNavigation(url)) event.preventDefault();
  });
  if (!portalSession.listenerCount('will-download'))
    portalSession.on('will-download', (event) => event.preventDefault());
  return win;
}

export interface AccountResult {
  candidates: Candidate[];
  courseCount: number;
  expiredCount: number;
  unknownCount: number;
  failures: string[];
}

export class PortalReader {
  private operations: Promise<unknown> = Promise.resolve();
  private loginWindow: BrowserWindow | null = null;
  private serviceWindow: BrowserWindow | null = null;
  private vault: SessionVault | null = null;
  private onAuthenticated: (() => void) | undefined;

  async initialize(onAuthenticated: () => void): Promise<void> {
    this.onAuthenticated = onAuthenticated;
    this.vault = new SessionVault(join(app.getPath('userData'), 'portal-session.bin'));
    await this.vault.restore(session.fromPartition('persist:whu-portal'));
  }

  async flush(): Promise<void> {
    if (this.vault) await this.vault.save(session.fromPartition('persist:whu-portal'));
  }

  private exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.operations.then(operation);
    this.operations = result.catch(() => undefined);
    return result;
  }

  keepAlive(): Promise<'active' | 'expired' | 'offline'> {
    return this.exclusive(async () => {
      try {
        if (!this.serviceWindow || this.serviceWindow.isDestroyed())
          this.serviceWindow = createPortalWindow(false);
        const win = this.serviceWindow;
        win.webContents.setBackgroundThrottling(false);
        if (new URL(win.webContents.getURL() || 'about:blank').hostname !== PORTAL_HOST)
          await win.loadURL(`${PORTAL}courselist.jsp?courseID=0`);
        // A login page can also return HTTP 200. Verify the actual course menu.
        const active: boolean = await win.webContents.executeJavaScriptInIsolatedWorld(999, [
          {
            code: `(${probeSession.toString()})()`,
          },
        ]);
        if (active) await this.flush();
        return active ? 'active' : 'expired';
      } catch {
        return 'offline';
      }
    });
  }

  async open(url = PORTAL): Promise<void> {
    if (!isAllowedNavigation(url)) throw new Error('不支持的网页地址。');
    if (this.loginWindow && !this.loginWindow.isDestroyed()) {
      this.loginWindow.show();
      this.loginWindow.focus();
      await this.loginWindow.loadURL(url);
      return;
    }
    const win = createPortalWindow(true);
    this.loginWindow = win;
    win.on('closed', () => {
      this.loginWindow = null;
    });
    let completed = false;
    win.webContents.on('did-finish-load', () => {
      void (async () => {
        if (
          completed ||
          win.isDestroyed() ||
          new URL(win.webContents.getURL()).hostname !== PORTAL_HOST
        )
          return;
        const courses: PortalCourse[] = await win.webContents.executeJavaScriptInIsolatedWorld(
          999,
          [{ code: `(${discoverCourses.toString()})()` }],
        );
        if (!courses.length || url !== PORTAL) return;
        completed = true;
        await this.flush();
        win.close();
        this.onAuthenticated?.();
      })().catch(() => undefined);
    });
    await win.loadURL(url);
  }

  readAccount(progress: (value: SyncProgress) => void): Promise<AccountResult> {
    return this.exclusive(() => this.scanAccount(progress));
  }

  private async scanAccount(progress: (value: SyncProgress) => void): Promise<AccountResult> {
    if (!this.serviceWindow || this.serviceWindow.isDestroyed())
      this.serviceWindow = createPortalWindow(false);
    const win = this.serviceWindow;
    win.webContents.setBackgroundThrottling(false);
    await win.loadURL(`${PORTAL}courselist.jsp?courseID=0`);
    const courses: PortalCourse[] = await win.webContents.executeJavaScriptInIsolatedWorld(999, [
      { code: `(${discoverCourses.toString()})()` },
    ]);
    if (!courses.length)
      throw new Error('未检测到已登录的课程列表，请点击“登录希冀账号”完成登录。');
    const result: AccountResult = {
      candidates: [],
      courseCount: courses.length,
      expiredCount: 0,
      unknownCount: 0,
      failures: [],
    };
    for (const [index, course] of courses.entries()) {
      progress({ completed: index, total: courses.length, course: course.name });
      try {
        const snapshot = await win.webContents.executeJavaScriptInIsolatedWorld(999, [
          {
            code: `(${scanCourse.toString()})(${JSON.stringify(course)}, ${classifySubmissionRows.toString()})`,
          },
        ]);
        for (const candidate of parseSnapshot(snapshot, course.name)) {
          if (!candidate.dueAt) result.unknownCount++;
          else if (Date.parse(candidate.dueAt) <= Date.now()) result.expiredCount++;
          else result.candidates.push(candidate);
        }
      } catch (error) {
        result.failures.push(course.name);
        if (error instanceof Error && /登录/.test(error.message)) throw error;
      }
      progress({ completed: index + 1, total: courses.length, course: course.name });
    }
    await this.flush();
    return result;
  }
}
