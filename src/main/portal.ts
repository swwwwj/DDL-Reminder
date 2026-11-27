import { BrowserWindow, session } from 'electron';
import { sourceInputSchema, type Candidate, type PageSnapshot, type Source } from '../shared/model';
import { collectPage, parseSnapshot } from './parser';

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
  win.webContents.session.on('will-download', (event) => event.preventDefault());
  return win;
}

export class PortalReader {
  private loginWindow: BrowserWindow | null = null;

  async open(url = PORTAL): Promise<void> {
    if (!isAllowedNavigation(url)) throw new Error('不支持的网页地址。');
    if (this.loginWindow && !this.loginWindow.isDestroyed()) {
      this.loginWindow.show();
      this.loginWindow.focus();
      await this.loginWindow.loadURL(url);
      return;
    }
    this.loginWindow = createPortalWindow(true);
    this.loginWindow.on('closed', () => {
      this.loginWindow = null;
    });
    await this.loginWindow.loadURL(url);
  }

  async currentPage(): Promise<{ name: string; url: string }> {
    if (!this.loginWindow || this.loginWindow.isDestroyed())
      throw new Error('请先打开希冀窗口并进入自己的作业列表。');
    const url = validateSourceUrl(this.loginWindow.webContents.getURL());
    const snapshot = await this.snapshot(this.loginWindow);
    if (snapshot.loginRequired) throw new Error('请先在希冀窗口完成登录。');
    return { name: snapshot.title.slice(0, 100) || '希冀作业', url };
  }

  private async snapshot(win: BrowserWindow): Promise<PageSnapshot> {
    return win.webContents.executeJavaScriptInIsolatedWorld(999, [
      { code: `(${collectPage.toString()})()` },
    ]);
  }

  async read(source: Source): Promise<Candidate[]> {
    validateSourceUrl(source.url);
    const win = createPortalWindow(false);
    win.webContents.setBackgroundThrottling(false);
    try {
      // loadURL is bounded independently of the portal's own network timeout.
      await Promise.race([
        win.loadURL(source.url),
        new Promise<never>((_resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error('网页加载超时，请检查网络后重试。')),
            25_000,
          );
          timer.unref();
          win.once('closed', () => clearTimeout(timer));
        }),
      ]);
      if (new URL(win.webContents.getURL()).hostname !== PORTAL_HOST)
        throw new Error('登录已失效，请重新登录希冀。');
      // Allow dynamically populated lists to settle, without interacting with the site.
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const snapshot = await this.snapshot(win);
      const candidates = parseSnapshot(snapshot, source.course);
      if (!candidates.length)
        throw new Error(
          '本页未识别到任务。请确认已登录，并添加包含截止时间的作业列表或详情页。现有任务已保留。',
        );
      return candidates;
    } finally {
      if (!win.isDestroyed()) win.destroy();
    }
  }
}
