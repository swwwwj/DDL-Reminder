import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  net,
  Notification,
  powerMonitor,
  protocol,
  screen,
  Tray,
} from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  preferencesSchema,
  stateSchema,
  taskInputSchema,
  type ViewState,
  type Source,
} from '../shared/model';
import { PORTAL, PortalReader, validateSourceUrl } from './portal';
import { Store } from './store';
import { reconcile } from './reconcile';
import { pendingReminders } from './reminders';
import { attachToDesktop, detachFromDesktop, prepareDesktopInput } from './window-mode';

protocol.registerSchemesAsPrivileged([
  { scheme: 'ddl', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
if (process.env.DDL_TEST_DATA) app.setPath('userData', resolve(process.env.DDL_TEST_DATA));
const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) app.quit();
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let syncing = false;
let syncTimer: ReturnType<typeof setInterval> | undefined;
let modeApplying = false;
let dialogOpen = false;
let modeQueue: Promise<void> = Promise.resolve();
let store: Store;
const portal = new PortalReader();
const uuid = z.string().uuid();
function iconPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'build/icon.png');
}

function view(): ViewState {
  const { version, tasks, sources, preferences } = store.state;
  return { version, tasks, sources, preferences, testMode: !!process.env.DDL_TEST_DATA };
}
async function persist(): Promise<ViewState> {
  await store.save();
  mainWindow?.webContents.send('state:changed', view());
  return view();
}
function showWindow(): void {
  mainWindow?.show();
  mainWindow?.focus();
}

function configureTray(): void {
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: '显示 DDL Reminder', click: showWindow },
      {
        label: 'App 模式',
        type: 'radio',
        checked: store.state.preferences.mode === 'app',
        click: () => {
          void setWindowMode('app').catch(reportBackgroundError);
        },
      },
      {
        label: '桌面模式',
        type: 'radio',
        checked: store.state.preferences.mode === 'desktop',
        click: () => {
          void setWindowMode('desktop').catch(reportBackgroundError);
        },
      },
      {
        label: '同步希冀',
        click: () => {
          void synchronize().catch(reportBackgroundError);
        },
      },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() },
    ]),
  );
}

function setWindowMode(mode: 'app' | 'desktop'): Promise<ViewState> {
  const operation = modeQueue.then(async () => {
    const win = mainWindow;
    if (!win || win.isDestroyed()) throw new Error('应用窗口不可用。');
    if (store.state.preferences.mode === mode) return view();
    modeApplying = true;
    try {
      if (mode === 'desktop') {
        store.state.bounds = win.getNormalBounds();
        store.state.desktopDisplayId = screen.getDisplayMatching(win.getBounds()).id;
        await attachToDesktop(win, store.state.desktopDisplayId);
        if (dialogOpen) await prepareDesktopInput(win);
      } else {
        await detachFromDesktop(
          win,
          store.state.bounds ?? { x: 40, y: 40, width: 1040, height: 760 },
          store.state.preferences.alwaysOnTop,
        );
      }
      store.state.preferences.mode = mode;
      if (app.isPackaged && store.state.preferences.launchAtLogin)
        app.setLoginItemSettings({
          openAtLogin: true,
          args: mode === 'desktop' ? [] : ['--hidden'],
        });
      configureTray();
      const state = await persist();
      if (mode === 'desktop' && !dialogOpen) win.showInactive();
      else showWindow();
      return state;
    } catch {
      await detachFromDesktop(
        win,
        store.state.bounds ?? { x: 40, y: 40, width: 1040, height: 760 },
        store.state.preferences.alwaysOnTop,
      ).catch(() => undefined);
      store.state.preferences.mode = 'app';
      configureTray();
      await persist();
      showWindow();
      throw new Error(
        '无法连接 Windows 桌面，已恢复 App 模式。请确认资源管理器桌面正常运行后重试。',
      );
    } finally {
      modeApplying = false;
    }
  });
  modeQueue = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}

function setDialogOpen(open: boolean): Promise<void> {
  const operation = modeQueue.then(async () => {
    const win = mainWindow;
    if (!win || win.isDestroyed()) return;
    if (store.state.preferences.mode !== 'desktop') {
      dialogOpen = open;
      return;
    }
    if (dialogOpen === open) return;
    modeApplying = true;
    try {
      if (open) await prepareDesktopInput(win);
      else {
        await attachToDesktop(win, store.state.desktopDisplayId);
        win.showInactive();
      }
      dialogOpen = open;
    } catch {
      // Keep a usable input window if Explorer has become unavailable mid-dialog.
      await detachFromDesktop(
        win,
        store.state.bounds ?? { x: 40, y: 40, width: 1040, height: 760 },
        store.state.preferences.alwaysOnTop,
      );
      dialogOpen = open;
      store.state.preferences.mode = 'app';
      configureTray();
      await persist();
      showWindow();
    } finally {
      modeApplying = false;
    }
  });
  modeQueue = operation.catch(() => undefined);
  return operation;
}

function accountSource(): Source {
  let source = store.state.sources[0];
  if (!source)
    source = {
      id: randomUUID(),
      name: '武汉大学希冀账号',
      url: PORTAL,
      course: '',
      enabled: true,
      lastSyncedAt: null,
      lastError: null,
      lastCount: 0,
      sessionStatus: 'unknown',
      sessionCheckedAt: null,
    };
  if (source.url !== PORTAL) {
    source.lastSyncedAt = null;
    source.lastCount = 0;
    source.courseCount = 0;
    source.expiredCount = 0;
    source.unknownCount = 0;
    source.lastError = null;
  }
  source.name = '武汉大学希冀账号';
  source.url = PORTAL;
  source.course = '';
  source.enabled = true;
  store.state.sources = [source];
  return source;
}

async function synchronize(): Promise<ViewState> {
  if (syncing) return view();
  syncing = true;
  const source = accountSource();
  mainWindow?.webContents.send('sync:changed', true);
  try {
    const result = await portal.readAccount((value) =>
      mainWindow?.webContents.send('sync:progress', value),
    );
    const now = new Date().toISOString();
    if (!result.failures.length) {
      for (const task of store.state.tasks) if (task.source === 'web') task.archived = true;
    }
    reconcile(store.state, source, result.candidates, now);
    Object.assign(source, {
      lastSyncedAt: now,
      sessionStatus: 'active',
      sessionCheckedAt: now,
      lastCount: result.candidates.filter((item) => item.submissionStatus !== 'submitted').length,
      submittedCount: result.candidates.filter((item) => item.submissionStatus === 'submitted')
        .length,
      courseCount: result.courseCount,
      expiredCount: result.expiredCount,
      unknownCount: result.unknownCount,
      lastError: result.failures.length
        ? `部分同步：${result.failures.join('、')}读取失败，未标记为完整同步。`
        : result.unknownCount
          ? `${result.unknownCount} 项截止时间无法确认，未加入待办。`
          : null,
    });
    return await persist();
  } catch (error) {
    source.lastError =
      error instanceof Error ? error.message.slice(0, 1000) : '账号同步失败，请重试。';
    source.sessionStatus = /登录/.test(source.lastError) ? 'expired' : 'offline';
    source.sessionCheckedAt = new Date().toISOString();
    return await persist();
  } finally {
    syncing = false;
    mainWindow?.webContents.send('sync:changed', false);
  }
}

function configureSync(): void {
  if (syncTimer) clearInterval(syncTimer);
  syncTimer = setInterval(() => {
    void synchronize().catch(reportBackgroundError);
  }, store.state.preferences.syncMinutes * 60_000);
}
let maintainingSession = false;
async function maintainSession(): Promise<void> {
  const source = store.state.sources[0];
  if (!source || syncing || maintainingSession) return;
  maintainingSession = true;
  try {
    source.sessionStatus = await portal.keepAlive();
    source.sessionCheckedAt = new Date().toISOString();
    await persist();
  } finally {
    maintainingSession = false;
  }
}
function reportBackgroundError(): void {
  mainWindow?.webContents.send('state:changed', view());
  // Never log portal URLs, page content, account details, or session data.
  console.error('Background operation failed; local data was retained.');
}
async function notifyDue(): Promise<void> {
  if (!Notification.isSupported()) return;
  const reminders = pendingReminders(store.state, Date.now());
  for (const { task, key, label } of reminders) {
    const notification = new Notification({
      title: `${label} · ${task.title}`,
      body: task.course || 'DDL Reminder',
      silent: false,
    });
    notification.on('click', showWindow);
    notification.show();
    store.state.notificationLedger[key] = new Date().toISOString();
  }
  if (reminders.length) await store.save();
}

function registerIpc(): void {
  function handle(name: string, handler: (...args: unknown[]) => unknown): void {
    ipcMain.handle(name, (event, ...args: unknown[]) => {
      if (
        event.sender !== mainWindow?.webContents ||
        event.senderFrame !== mainWindow.webContents.mainFrame
      )
        throw new Error('无权访问桌面接口。');
      return handler(...args);
    });
  }
  handle('state:get', () => view());
  handle('task:save', async (input, rawId) => {
    const data = taskInputSchema.parse(input);
    const now = new Date().toISOString();
    if (rawId !== undefined) {
      const task = store.state.tasks.find((item) => item.id === uuid.parse(rawId));
      if (!task) throw new Error('任务不存在。');
      Object.assign(task, data, { updatedAt: now });
    } else {
      store.state.tasks.push({
        ...data,
        id: randomUUID(),
        completed: false,
        source: 'manual',
        sourceId: null,
        sourceKey: null,
        sourceUrl: null,
        evidence: '',
        createdAt: now,
        updatedAt: now,
        archived: false,
        submissionStatus: 'unknown',
        submissionCheckedAt: null,
        completedAt: null,
      });
    }
    return persist();
  });
  handle('task:complete', async (rawId, value) => {
    const task = store.state.tasks.find((item) => item.id === uuid.parse(rawId));
    if (!task) throw new Error('任务不存在。');
    const completed = z.boolean().parse(value);
    if (task.completed !== completed) {
      task.completed = completed;
      task.completedAt = completed ? new Date().toISOString() : null;
      task.updatedAt = new Date().toISOString();
    }
    return persist();
  });
  handle('task:delete', async (rawId) => {
    store.state.tasks = store.state.tasks.filter((item) => item.id !== uuid.parse(rawId));
    return persist();
  });
  handle('source:open', async () => {
    if (syncing) throw new Error('正在后台读取课程，请等待同步完成。');
    accountSource();
    await persist();
    return portal.open();
  });
  handle('source:sync', () => synchronize());
  handle('preferences:set', async (input) => {
    const preferences = preferencesSchema.parse(input);
    preferences.opacity = 1;
    preferences.mode = store.state.preferences.mode;
    if (preferences.launchAtLogin !== store.state.preferences.launchAtLogin) {
      if (!app.isPackaged && preferences.launchAtLogin)
        throw new Error('开机启动仅在安装版中可用。');
      app.setLoginItemSettings({
        openAtLogin: preferences.launchAtLogin,
        args: preferences.mode === 'desktop' ? [] : ['--hidden'],
      });
    }
    store.state.preferences = preferences;
    mainWindow?.setOpacity(1);
    mainWindow?.setAlwaysOnTop(preferences.mode === 'app' && preferences.alwaysOnTop);
    configureSync();
    return persist();
  });
  handle('window:mode', (value) => setWindowMode(z.enum(['app', 'desktop']).parse(value)));
  handle('window:dialog', (value) => setDialogOpen(z.boolean().parse(value)));
  handle('data:export', async () => {
    const result = await dialog.showSaveDialog({
      title: '导出任务备份',
      defaultPath: 'ddl-reminder-backup.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return false;
    // Only portable task data; never export cookies, session files or window coordinates.
    await writeFile(
      result.filePath,
      JSON.stringify({ ...view(), notificationLedger: {} }, null, 2),
      'utf8',
    );
    return true;
  });
  handle('data:import', async () => {
    if (syncing) throw new Error('请等待同步结束后再导入备份。');
    const result = await dialog.showOpenDialog({
      title: '导入任务备份',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    const file = result.filePaths[0];
    if (result.canceled || !file) return null;
    const raw = await readFile(file, 'utf8');
    if (raw.length > 10_000_000) throw new Error('备份文件过大。');
    const restored = stateSchema.parse(JSON.parse(raw));
    for (const source of restored.sources) validateSourceUrl(source.url);
    const confirmation = await dialog.showMessageBox({
      type: 'question',
      title: '恢复备份',
      message: `用备份中的 ${restored.tasks.length} 项任务替换当前列表？`,
      detail: '当前数据会先保存到本地恢复前备份文件。',
      buttons: ['取消', '恢复备份'],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirmation.response !== 1) return null;
    await writeFile(
      join(app.getPath('userData'), `before-import-${Date.now()}.json`),
      JSON.stringify(store.state),
      'utf8',
    );
    store.state.tasks = restored.tasks;
    store.state.sources = restored.sources;
    store.state.notificationLedger = {};
    return persist();
  });
  handle('task:source', (rawId) => {
    if (syncing) throw new Error('正在后台读取课程，请等待同步完成。');
    const task = store.state.tasks.find((item) => item.id === uuid.parse(rawId));
    if (!task?.sourceUrl) throw new Error('这个任务没有网页链接。');
    return portal.open(validateSourceUrl(task.sourceUrl));
  });
  handle('window:action', (input) => {
    const action = z.enum(['hide', 'minimize', 'maximize']).parse(input);
    if (action === 'hide') mainWindow?.hide();
    if (action === 'minimize') mainWindow?.minimize();
    if (action === 'maximize') {
      if (mainWindow?.isMaximized()) mainWindow.unmaximize();
      else mainWindow?.maximize();
    }
  });
}

async function createWindow(): Promise<void> {
  const area = screen.getPrimaryDisplay().workArea;
  const saved = store.state.bounds;
  const width = Math.min(Math.max(saved?.width ?? 1040, 380), area.width);
  const height = Math.min(Math.max(saved?.height ?? 760, 580), area.height);
  const bounds = {
    width,
    height,
    x: saved?.x ?? area.x + area.width - width - 24,
    y: saved?.y ?? area.y + Math.max(12, Math.round((area.height - height) / 2)),
  };
  const visible = screen
    .getAllDisplays()
    .some(
      ({ workArea }) =>
        bounds.x + 80 > workArea.x &&
        bounds.x < workArea.x + workArea.width - 80 &&
        bounds.y + 50 > workArea.y &&
        bounds.y < workArea.y + workArea.height - 50,
    );
  if (!visible) {
    bounds.x = area.x + 24;
    bounds.y = area.y + 24;
  }
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 380,
    minHeight: 580,
    frame: false,
    transparent: false,
    roundedCorners: true,
    backgroundColor: '#f9f8fc',
    show: false,
    title: 'DDL Reminder',
    icon: iconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.setOpacity(1);
  mainWindow.setAlwaysOnTop(store.state.preferences.alwaysOnTop);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  mainWindow.webContents.session.setPermissionRequestHandler((_web, _permission, callback) =>
    callback(false),
  );
  mainWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
  let boundsTimer: ReturnType<typeof setTimeout> | undefined;
  const rememberBounds = () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
      if (
        mainWindow &&
        !mainWindow.isDestroyed() &&
        store.state.preferences.mode === 'app' &&
        !modeApplying &&
        !mainWindow.isMaximized() &&
        !mainWindow.isMinimized()
      ) {
        store.state.bounds = mainWindow.getBounds();
        void store.save().catch(reportBackgroundError);
      }
    }, 400);
  };
  mainWindow.on('move', rememberBounds);
  mainWindow.on('resize', rememberBounds);
  mainWindow.once('ready-to-show', () => {
    if (store.state.preferences.mode === 'app' && !process.argv.includes('--hidden')) showWindow();
  });
  if (process.env.ELECTRON_RENDERER_URL && !app.isPackaged)
    await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  else await mainWindow.loadURL('ddl://desktop/index.html');
  if (store.state.preferences.mode === 'desktop') {
    modeApplying = true;
    try {
      await attachToDesktop(mainWindow, store.state.desktopDisplayId);
      mainWindow.showInactive();
    } catch {
      await detachFromDesktop(mainWindow, bounds, store.state.preferences.alwaysOnTop).catch(
        () => undefined,
      );
      store.state.preferences.mode = 'app';
      await persist();
      showWindow();
    } finally {
      modeApplying = false;
    }
  }
}

if (singleInstance) {
  app.on('second-instance', showWindow);
  app.on('before-quit', (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    void portal
      .flush()
      .catch(reportBackgroundError)
      .finally(() => app.quit());
  });
  app.on('activate', showWindow);
  void app
    .whenReady()
    .then(async () => {
      app.setAppUserModelId('cn.swwwwj.ddlreminder');
      store = new Store(join(app.getPath('userData'), 'state.json'));
      await store.load();
      store.state.preferences.opacity = 1;
      await store.save();
      await portal.initialize(() => {
        void synchronize().catch(reportBackgroundError);
      });
      const rendererRoot = resolve(__dirname, '../renderer');
      protocol.handle('ddl', (request) => {
        const url = new URL(request.url);
        const file = resolve(rendererRoot, `.${decodeURIComponent(url.pathname)}`);
        if (url.hostname !== 'desktop' || !file.startsWith(`${rendererRoot}${sep}`))
          return new Response('Forbidden', { status: 403 });
        return net.fetch(pathToFileURL(file).href);
      });
      registerIpc();
      await createWindow();
      Menu.setApplicationMenu(null);
      tray = new Tray(nativeImage.createFromPath(iconPath()).resize({ width: 24, height: 24 }));
      tray.setToolTip('DDL Reminder');
      configureTray();
      let displayTimer: ReturnType<typeof setTimeout> | undefined;
      const redock = () => {
        if (displayTimer) clearTimeout(displayTimer);
        displayTimer = setTimeout(() => {
          if (
            mainWindow &&
            !mainWindow.isDestroyed() &&
            store.state.preferences.mode === 'desktop' &&
            !dialogOpen &&
            !modeApplying
          )
            void attachToDesktop(mainWindow, store.state.desktopDisplayId).catch(
              reportBackgroundError,
            );
        }, 250);
      };
      screen.on('display-metrics-changed', redock);
      screen.on('display-added', redock);
      screen.on('display-removed', redock);
      tray.on('double-click', showWindow);
      configureSync();
      setInterval(() => {
        void maintainSession().catch(reportBackgroundError);
      }, 60_000);
      setInterval(() => {
        void notifyDue().catch(reportBackgroundError);
      }, 60_000);
      powerMonitor.on('resume', () => {
        void synchronize().catch(reportBackgroundError);
        void notifyDue().catch(reportBackgroundError);
      });
      if (!process.env.DDL_TEST_DATA) {
        void synchronize().catch(reportBackgroundError);
        void notifyDue().catch(reportBackgroundError);
      }
    })
    .catch((error: unknown) => {
      dialog.showErrorBox(
        'DDL Reminder 无法启动',
        error instanceof Error ? error.message : '未知错误。',
      );
      app.quit();
    });
}
