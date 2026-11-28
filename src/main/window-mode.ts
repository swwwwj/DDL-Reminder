import { app, BrowserWindow, screen } from 'electron';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import type { Rectangle } from 'electron';

const run = promisify(execFile);
export function dockHelperPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'desktop-helper/DesktopDock.exe')
    : join(__dirname, '../native/DesktopDock.exe');
}

function handle(window: BrowserWindow): string {
  return window.getNativeWindowHandle().readBigUInt64LE().toString();
}
export async function attachToDesktop(
  window: BrowserWindow,
  displayId?: number,
): Promise<Rectangle> {
  const area = (
    screen.getAllDisplays().find((display) => display.id === displayId) ??
    (displayId === undefined
      ? screen.getDisplayMatching(window.getBounds())
      : screen.getPrimaryDisplay())
  ).workArea;
  const width = Math.min(360, area.width - 24);
  const bounds = {
    x: area.x + area.width - width - 12,
    y: area.y + 12,
    width,
    height: Math.max(100, area.height - 24),
  };
  window.unmaximize();
  window.setMinimumSize(Math.min(300, width), Math.min(260, bounds.height));
  window.setBounds(bounds);
  window.setAlwaysOnTop(false);
  window.setSkipTaskbar(true);
  window.setResizable(false);
  window.setMovable(false);
  const physical = screen.dipToScreenRect(window, bounds);
  await run(
    dockHelperPath(),
    [
      'attach',
      handle(window),
      String(process.pid),
      ...[physical.x, physical.y, physical.width, physical.height].map((value) =>
        String(Math.round(value)),
      ),
    ],
    { windowsHide: true, timeout: 5000 },
  );
  return bounds;
}
export async function detachFromDesktop(
  window: BrowserWindow,
  bounds: Rectangle,
  alwaysOnTop: boolean,
): Promise<void> {
  await run(dockHelperPath(), ['detach', handle(window), String(process.pid)], {
    windowsHide: true,
    timeout: 5000,
  });
  window.setMinimumSize(380, 580);
  window.setResizable(true);
  window.setMovable(true);
  window.setSkipTaskbar(false);
  window.setBounds(bounds);
  window.setAlwaysOnTop(alwaysOnTop);
}

/** Restore a top-level input queue while a form is open, retaining widget geometry. */
export async function prepareDesktopInput(window: BrowserWindow): Promise<void> {
  const bounds = window.getBounds();
  await run(dockHelperPath(), ['detach', handle(window), String(process.pid)], {
    windowsHide: true,
    timeout: 5000,
  });
  window.setBounds(bounds);
  window.setFocusable(true);
  window.show();
  window.focus();
  window.webContents.focus();
}
