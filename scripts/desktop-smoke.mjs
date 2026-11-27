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
  for (const phrase of [
    '按截止时间、重要程度和预计耗时安排顺序',
    '计划可以调整，你的节奏由你决定。',
    '保存在这台电脑上',
    '你的时间，自有节奏',
  ])
    await expect(page.getByText(phrase, { exact: true })).toHaveCount(0);
  await page.screenshot({ path: join(artifacts, 'desktop-empty.png') });
  await page.getByRole('button', { name: '添加任务', exact: true }).first().click();
  await page.getByLabel('任务名称', { exact: true }).fill('示例手动安排');
  await page.getByLabel('课程 / 分类', { exact: true }).fill('示例课程');
  await page.locator('input[name="dueAt"]').fill(chinaDue);
  await page.getByLabel('重要程度', { exact: true }).selectOption('high');
  await page.getByLabel('预计耗时（小时）', { exact: true }).fill('3');
  await page.getByRole('button', { name: '保存任务', exact: true }).click();
  await page
    .getByRole('button', { name: /全部任务/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: '示例手动安排', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '编辑 示例手动安排', exact: true }).click();
  await page.getByLabel('备注', { exact: true }).fill('提交前核对课程要求');
  await page.getByRole('button', { name: '保存任务', exact: true }).click();

  // Controlled account with two courses, a future unopened assignment, an expired
  // assignment with a misleading countdown, and an ambiguous date. No real account.
  await application.evaluate(
    async ({ session }, future) => {
      const portal = session.fromPartition('persist:whu-portal');
      await portal.cookies.set({
        url: 'https://cslabcg.whu.edu.cn',
        name: 'ddl-test-session',
        value: 'fixture-session',
        httpOnly: true,
        secure: true,
      });
      let course = '101';
      const courses =
        '<a href="/courselist.jsp?courseID=101">示例课程甲</a><a href="/courselist.jsp?courseID=202">示例课程乙</a>';
      const menu =
        '<div class="dropdown-item-course" value="101">示例课程甲</div><div class="dropdown-item-course" value="202">示例课程乙</div>';
      const period = '作业时间：2026-01-01 00:00:00 至 ' + future;
      const past = '作业时间：2020-01-01 00:00:00 至 2020-02-01 23:59:00';
      const title = (id) =>
        ({
          1: '示例自动作业',
          2: '示例过期作业',
          3: '示例未开放作业',
          4: '示例日期不明',
          6: '示例已提交作业',
        })[id];
      const submissionTable = (id) =>
        '<table class="table"><thead><tr><th>题目</th><th>提交/评阅状态</th></tr></thead><tbody>' +
        (id === '6'
          ? Array(9).fill('初次提交时间: 2026-11-18 09:16:51')
          : id === '1'
            ? ['初次提交时间: 2026-11-18 09:16:51', '未提交']
            : ['未提交']
        )
          .map((status, i) => '<tr><td>示例题目' + i + '</td><td>' + status + '</td></tr>')
          .join('') +
        '</tbody></table>';
      const detail = (id) =>
        '<div class="shadow-sm"><h4>' +
        title(id) +
        '</h4><p>' +
        (id === '2' ? past : id === '4' ? '截止时间：下周五' : period) +
        '</p></div>' +
        submissionTable(id);
      const links = ['1', '2', '3', '4', '6']
        .map(
          (id) =>
            '<a class="list-group-item" href="/assignment/index.jsp?courseID=101&assignID=' +
            id +
            '">' +
            title(id) +
            '</a>',
        )
        .join('');
      const card = (name, time, href) =>
        '<div class="main-zy"><p class="main-title">' +
        name +
        '</p><div class="main-time">' +
        time +
        '</div><div class="main-time-s">三天后截止</div><a href="' +
        href +
        '">进入</a></div>';
      await portal.protocol.handle('https', (request) => {
        const url = new URL(request.url);
        let html = '';
        if (url.pathname === '/') html = '<a href="/courselist.jsp?courseID=0">登录示例账号</a>';
        else if (url.pathname === '/courselist.jsp') {
          if (url.searchParams.get('courseID') === '0') html = courses;
          else {
            course = url.searchParams.get('courseID');
            html =
              menu +
              (course === '101'
                ? '<a href="/includes/redirect.jsp?tab=-2">在线作业</a><script>$("#x").load("assignment/mainActiveAssigns.jsp");</script>'
                : '<a href="/includes/redirect.jsp?tab=-7">云实验</a><script>$("#x").load("exp/mainActiveEXPs.jsp");</script>');
          }
        } else if (url.pathname === '/assignment/mainActiveAssigns.jsp')
          html =
            card('示例自动作业', period, 'assignment/index.jsp?assignID=1') +
            card('示例过期作业', past, 'assignment/index.jsp?assignID=2') +
            card('示例已提交作业', period, 'assignment/index.jsp?assignID=6');
        else if (url.pathname === '/exp/mainActiveEXPs.jsp')
          html = card('示例云实验', period, 'exp/index.jsp?assignID=5');
        else if (url.pathname === '/includes/redirect.jsp')
          html =
            course === '101'
              ? links + detail('1')
              : '<div class="shadow-sm"><h4>示例云实验</h4><p>' +
                period +
                '</p></div><a class="list-group-item" href="/exp/index.jsp?courseID=202&assignID=5">示例云实验</a>';
        else if (url.pathname === '/assignment/index.jsp')
          html = links + detail(url.searchParams.get('assignID'));
        return new Response(
          '<!doctype html><html><head><meta charset="utf-8"><title>示例希冀账号</title></head><body>' +
            html +
            '</body></html>',
          { headers: { 'content-type': 'text/html; charset=utf-8' } },
        );
      });
    },
    chinaDue.replace('T', ' ') + ':00',
  );
  await page.getByRole('button', { name: '网页连接', exact: true }).click();
  const remotePromise = application.waitForEvent('window');
  await page.getByRole('button', { name: '登录希冀账号', exact: true }).click();
  const remote = await remotePromise;
  await remote.waitForLoadState();
  expect(await remote.evaluate(() => typeof window.desktop)).toBe('undefined');
  expect(await remote.evaluate(() => typeof window.require)).toBe('undefined');
  await remote.getByRole('link', { name: '登录示例账号' }).click();
  await expect.poll(() => remote.isClosed()).toBe(true);
  await expect
    .poll(async () => (await page.evaluate(() => window.desktop.getState())).sources[0]?.lastCount)
    .toBe(3);
  await expect(page.getByRole('button', { name: '立即同步所有课程' })).toBeEnabled();
  await page.getByRole('button', { name: '立即同步所有课程' }).click();
  await expect(page.getByRole('button', { name: '立即同步所有课程' })).toBeEnabled();
  const state = await page.evaluate(() => window.desktop.getState());
  expect(state.sources[0]).toMatchObject({
    courseCount: 2,
    lastCount: 3,
    expiredCount: 1,
    unknownCount: 1,
    submittedCount: 1,
  });
  expect(state.tasks).toHaveLength(5);
  expect(state.tasks.filter((task) => task.completed)).toHaveLength(0);
  expect(
    state.tasks
      .filter((task) => task.source === 'web')
      .every((task) => task.course && Date.parse(task.dueAt) > Date.now()),
  ).toBe(true);
  await page
    .getByRole('button', { name: /全部任务/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: '示例未开放作业', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '示例过期作业', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '示例已提交作业', exact: true })).toHaveCount(0);
  const status = page.getByRole('status').filter({ hasText: '部分课程需要检查' });
  if (await status.count()) await status.click();
  await page.screenshot({ path: join(artifacts, 'desktop-tasks.png') });
  await page.getByRole('button', { name: '完成 示例手动安排', exact: true }).click();
  const checkedAt = (await page.evaluate(() => window.desktop.getState())).tasks.find(
    (task) => task.source === 'manual',
  ).completedAt;
  await page.evaluate(() => window.desktop.sync());
  const afterSync = await page.evaluate(() => window.desktop.getState());
  expect(afterSync.tasks.filter((task) => task.completed)).toHaveLength(1);
  expect(afterSync.tasks.find((task) => task.source === 'manual').completedAt).toBe(checkedAt);
  await page
    .getByRole('button', { name: /已完成/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: '示例手动安排', exact: true })).toBeVisible();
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
  expect(restored.tasks).toHaveLength(5);
  expect(restored.tasks.find((task) => task.source === 'manual')).toMatchObject({
    completed: true,
    notes: '提交前核对课程要求',
  });
  expect(restored.preferences.alwaysOnTop).toBe(true);
  expect(restored.preferences.opacity).toBe(1);
  const cookieRestored = await application.evaluate(async ({ session }) => {
    const cookies = await session
      .fromPartition('persist:whu-portal')
      .cookies.get({ name: 'ddl-test-session' });
    return cookies.some((cookie) => cookie.value === 'fixture-session');
  });
  expect(cookieRestored).toBe(true);
  const vault = await readFile(join(profile, 'portal-session.bin'));
  expect(vault.includes(Buffer.from('fixture-session'))).toBe(false);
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
          'account-wide-course-traversal',
          'future-unopened-assignment',
          'expired-and-ambiguous-exclusion',
          'web-import-idempotency',
          'encrypted-session-restart',
          'submitted-assignment-exclusion',
          'manual-completion-stable-across-sync',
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
