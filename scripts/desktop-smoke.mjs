import { _electron as electron, expect } from '@playwright/test';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const packaged = process.argv.includes('--packaged');
const artifacts = join(root, 'artifacts', ...(packaged ? ['packaged'] : []));
await mkdir(artifacts, { recursive: true });
const profile = await mkdtemp(join(artifacts, 'smoke-profile-'));
const env = { ...process.env, DDL_TEST_DATA: profile };
delete env.ELECTRON_RUN_AS_NODE;
let application;
const errors = [];
const due = new Date(Date.now() + 3_600_000);
const chinaDue = new Date(due.getTime() + 8 * 3_600_000).toISOString().slice(0, 16);

async function launch() {
  const instance = await electron.launch({
    ...(packaged
      ? { executablePath: join(root, 'release/win-unpacked/DDL Reminder.exe'), args: [] }
      : { args: [root] }),
    cwd: root,
    env,
    timeout: 30_000,
  });
  const page = await instance.firstWindow();
  page.on('pageerror', (error) => errors.push(error.message));
  await expect(page.getByRole('heading', { name: /把时间/ })).toBeVisible();
  return { instance, page };
}

try {
  let launched = await launch();
  application = launched.instance;
  let page = launched.page;
  await page.screenshot({ path: join(artifacts, 'desktop-empty.png') });
  await page.getByRole('button', { name: '添加任务', exact: true }).first().click();
  await page.getByLabel('任务名称', { exact: true }).fill('软件工程 · 需求规格说明书');
  await page.getByLabel('课程 / 分类', { exact: true }).fill('软件工程');
  await page.locator('input[name="dueAt"]').fill(chinaDue);
  await page.getByLabel('重要程度', { exact: true }).selectOption('high');
  await page.getByLabel('预计耗时（小时）', { exact: true }).fill('3');
  await page.getByRole('button', { name: '保存任务', exact: true }).click();
  await page
    .getByRole('button', { name: /全部任务/ })
    .first()
    .click();
  await expect(
    page.getByRole('button', { name: '软件工程 · 需求规格说明书', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '编辑 软件工程 · 需求规格说明书', exact: true }).click();
  await page.getByLabel('备注', { exact: true }).fill('提交前核对课程要求');
  await page.getByRole('button', { name: '保存任务', exact: true }).click();

  // Exercise the actual remote reader against deterministic, local HTTPS responses.
  // No school account or external request is used in this test.
  const fixture = `<!doctype html><html><head><meta charset="utf-8"><title>软件工程作业</title></head><body><table><tr><td><a href="https://cslabcg.whu.edu.cn/test/task.jsp?id=1">实验报告 · 迭代计划</a></td><td>截止时间：${chinaDue.replace('T', ' ')}</td></tr><tr><td><a href="https://cslabcg.whu.edu.cn/test/task.jsp?id=2">课程论文 · 选题</a></td><td>截止日期：下周五</td></tr></table></body></html>`;
  await application.evaluate(async ({ session }, html) => {
    await session
      .fromPartition('persist:whu-portal')
      .protocol.handle(
        'https',
        () => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }),
      );
  }, fixture);
  await page.getByRole('button', { name: '网页连接', exact: true }).click();
  await page.getByRole('button', { name: '填写页面地址', exact: true }).click();
  await page.getByLabel('页面名称', { exact: true }).fill('软件工程 · 作业列表');
  await page
    .getByLabel('网页地址', { exact: true })
    .fill('https://cslabcg.whu.edu.cn/test/list.jsp');
  await page.getByLabel('所属课程', { exact: true }).fill('软件工程');
  await page.getByRole('button', { name: '保存网页', exact: true }).click();
  await page.getByRole('button', { name: '立即同步', exact: true }).click();
  await expect(page.getByText('已识别 2 项', { exact: false })).toBeVisible({ timeout: 35_000 });
  await expect(page.getByRole('button', { name: '立即同步', exact: true })).toBeEnabled();
  const tableFixture = fixture
    .replace('<table>', '<table><thead><tr><th>任务</th><th>截止时间</th></tr></thead>')
    .replace('截止时间：', '')
    .replace('截止日期：', '');
  await application.evaluate(async ({ session }, html) => {
    const protocol = session.fromPartition('persist:whu-portal').protocol;
    protocol.unhandle('https');
    await protocol.handle(
      'https',
      () => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }),
    );
  }, tableFixture);
  await page.getByRole('button', { name: '立即同步', exact: true }).click();
  await expect(page.getByRole('button', { name: '立即同步', exact: true })).toBeEnabled({
    timeout: 35_000,
  });
  await expect(page.getByText('同步完成', { exact: true })).toBeVisible({ timeout: 35_000 });
  const state = await page.evaluate(() => window.desktop.getState());
  expect(state.tasks).toHaveLength(3);
  expect(state.tasks.find((task) => task.title === '课程论文 · 选题').dueAt).toBeNull();
  await page.getByRole('button', { name: /全部任务/ }).click();
  await expect(
    page.getByRole('button', { name: '实验报告 · 迭代计划', exact: true }),
  ).toBeVisible();
  await page.getByText('同步完成', { exact: true }).click();
  await page.screenshot({ path: join(artifacts, 'desktop-tasks.png') });
  await page.getByRole('button', { name: '完成 软件工程 · 需求规格说明书', exact: true }).click();
  await page
    .getByRole('button', { name: /已完成/ })
    .first()
    .click();
  await expect(
    page.getByRole('button', { name: '软件工程 · 需求规格说明书', exact: true }),
  ).toBeVisible();

  // Validate that remote windows receive no desktop bridge.
  const remotePromise = application.waitForEvent('window');
  await page.evaluate(() => window.desktop.openSource());
  const remote = await remotePromise;
  await remote.waitForLoadState();
  expect(await remote.evaluate(() => typeof window.desktop)).toBe('undefined');
  expect(await remote.evaluate(() => typeof window.require)).toBe('undefined');
  await remote.close();
  await page.getByRole('button', { name: '偏好设置', exact: true }).click();
  await page.getByLabel('始终置顶', { exact: false }).check();
  await page.getByRole('button', { name: '保存设置', exact: true }).click();
  await expect(page.getByText('偏好设置已保存', { exact: true })).toBeVisible();
  await page.getByText('偏好设置已保存', { exact: true }).click();
  await page.screenshot({ path: join(artifacts, 'desktop-settings.png') });
  const nativeWindow = await application.browserWindow(page);
  const resized = await nativeWindow.evaluate((win) => {
    win.unmaximize();
    win.setMinimumSize(380, 580);
    win.setSize(420, 740);
    return win.getBounds();
  });
  console.log('Compact native window:', resized);
  await page.setViewportSize({ width: 420, height: 740 });
  await page.getByLabel('切换页面', { exact: true }).selectOption('all');
  await page.screenshot({ path: join(artifacts, 'desktop-compact.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await application.close();
  application = undefined;

  launched = await launch();
  application = launched.instance;
  page = launched.page;
  const restored = await page.evaluate(() => window.desktop.getState());
  expect(restored.tasks).toHaveLength(3);
  expect(restored.tasks.find((task) => task.source === 'manual')).toMatchObject({
    completed: true,
    notes: '提交前核对课程要求',
  });
  expect(restored.preferences.alwaysOnTop).toBe(true);
  expect(errors).toEqual([]);
  const disk = JSON.parse(await readFile(join(profile, 'state.json'), 'utf8'));
  expect(disk.version).toBe(1);
  await writeFile(
    join(artifacts, 'desktop-smoke-result.json'),
    JSON.stringify(
      {
        passed: true,
        checks: [
          'manual-create-edit-complete',
          'web-import-idempotency',
          'ambiguous-date-review',
          'remote-process-isolation',
          'preferences',
          'compact-layout',
          'restart-persistence',
        ],
        rendererErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log('Desktop smoke checks passed. Screenshots and report: artifacts/');
} catch (error) {
  if (application) {
    const page = application.windows()[0];
    if (page)
      await page
        .screenshot({ path: join(artifacts, 'desktop-failure.png') })
        .catch(() => undefined);
  }
  throw error;
} finally {
  if (application) await application.close();
}
