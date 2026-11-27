import type { PageSnapshot, PortalCourse, SubmissionStatus } from '../shared/model';

/** Runs in the portal's isolated world. Never returns account or credential fields. */
export function discoverCourses(): PortalCourse[] {
  const courses = new Map<string, PortalCourse>();
  for (const element of document.querySelectorAll(
    'a[href*="courselist.jsp?courseID="],.dropdown-item-course[value]',
  )) {
    const id =
      element.getAttribute('value') ??
      new URL(element.getAttribute('href')!, location.href).searchParams.get('courseID');
    const name = element.textContent?.trim();
    if (id && /^\d+$/.test(id) && id !== '0' && name) courses.set(id, { id, name });
  }
  return [...courses.values()];
}

/** Requests one course at a time: the server keeps current-course context in the session. */
export async function scanCourse(
  course: PortalCourse,
  classify: (rows: string[]) => SubmissionStatus,
): Promise<PageSnapshot> {
  const origin = location.origin;
  const rows: PageSnapshot['rows'] = [];
  const visited = new Set<string>();
  const request = async (path: string) => {
    const response = await fetch(path, {
      credentials: 'include',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error('课程页面读取失败，请稍后重试。');
    if (new URL(response.url).origin !== origin) throw new Error('登录已失效，请重新登录希冀。');
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (doc.querySelector('input[type="password"]'))
      throw new Error('登录已失效，请重新登录希冀。');
    return { doc, url: response.url };
  };
  const canonical = (raw: string, base: string): string | null => {
    try {
      const url = new URL(raw, base);
      if (
        url.origin !== origin ||
        !/^\/(assignment|exp|exam|MOOC|pages\/contest)\//.test(url.pathname)
      )
        return null;
      if (
        /do[A-Z]|start|submit|delete|remove|answer|download|result|problem/i.test(
          url.pathname + url.search,
        )
      )
        return null;
      const id = [...url.searchParams].find(
        ([key, value]) =>
          /^(assignID|examID|contestID|moocID|defenseID)$/i.test(key) && /^[\w-]+$/.test(value),
      );
      if (!id) return null;
      const clean = new URL(url.pathname, origin);
      clean.searchParams.set('courseID', course.id);
      clean.searchParams.set(id[0], id[1]);
      return clean.href;
    } catch {
      return null;
    }
  };
  const add = (
    title: string,
    time: string,
    raw: string,
    base: string,
    submissionStatus: SubmissionStatus = 'unknown',
  ) => {
    const url = canonical(raw, base);
    if (!url || !title.trim() || !/时间|截止|期限|deadline/i.test(time)) return;
    // The title belongs to this task card; no document-title or whole-body fallback.
    const existing = rows.find((row) => row.url === url);
    if (existing) {
      if (submissionStatus !== 'unknown') existing.submissionStatus = submissionStatus;
      return;
    }
    rows.push({
      title: title.trim().slice(0, 200),
      text: `${title.trim()}\n${time.trim()}`.slice(0, 4000),
      url,
      submissionStatus,
    });
  };
  const extract = (doc: Document, base: string) => {
    const statuses: string[] = [];
    for (const table of doc.querySelectorAll('table')) {
      const headers = [
        ...table.querySelectorAll('thead tr:first-child > th,thead tr:first-child > td'),
      ].map((cell) => cell.textContent?.trim() ?? '');
      const column = headers.findIndex((label) => /提交.*状态|提交情况|完成状态/.test(label));
      if (column < 0) continue;
      for (const row of table.querySelectorAll('tbody > tr')) {
        if (row.closest('table') !== table || row.children.length < headers.length) continue;
        const cell = row.children[column];
        if (cell) statuses.push(cell.textContent?.trim() ?? '');
      }
    }
    if (!statuses.length) {
      for (const status of doc.querySelectorAll(
        '.submission-status,.submit-status,[data-submission-status]',
      ))
        statuses.push(status.textContent ?? '');
    }
    const submissionStatus = classify(statuses);
    for (const card of doc.querySelectorAll('.main-zy')) {
      const title = card.querySelector('.main-title')?.textContent ?? '';
      const time = card.querySelector('.main-time')?.textContent ?? '';
      const href = card.querySelector('a[href]')?.getAttribute('href');
      if (href) add(title, time, href, `${origin}/`);
    }
    for (const card of doc.querySelectorAll(
      '.shadow-sm,.assignment-info,.exam-info,.experiment-info',
    )) {
      const title = card.querySelector('h1,h2,h3,h4,h5,.main-title')?.textContent?.trim() ?? '';
      const time = [...card.querySelectorAll('p,.main-time')]
        .map((element) => element.textContent ?? '')
        .filter((text) => /作业时间|考试时间|实验时间|起止时间|截止时间|结束时间/.test(text))
        .join('\n');
      const selected = [...doc.querySelectorAll<HTMLAnchorElement>('.list-group-item[href]')].find(
        (link) => link.textContent?.trim() === title,
      );
      if (title && time)
        add(title, time, selected?.getAttribute('href') ?? base, base, submissionStatus);
    }
    for (const row of doc.querySelectorAll('tr')) {
      const link = [...row.querySelectorAll('a[href]')].find((element) =>
        canonical(element.getAttribute('href')!, base),
      );
      if (!link) continue;
      const header = row.closest('table')?.querySelector('thead tr');
      const labels = header ? [...header.children].map((cell) => cell.textContent?.trim()) : [];
      const text = [...row.children]
        .map((cell, i) => `${labels[i] ?? ''}：${cell.textContent?.trim()}`)
        .join('\n');
      add(link.textContent ?? '', text, link.getAttribute('href')!, base);
    }
  };
  const main = await request(`/courselist.jsp?courseID=${encodeURIComponent(course.id)}`);
  if (!main.doc.querySelector('.dropdown-item-course,a[href*="courselist.jsp?courseID="]'))
    throw new Error('登录已失效，请重新登录希冀。');
  extract(main.doc, main.url);
  const fragments = new Set<string>();
  for (const script of main.doc.scripts) {
    for (const match of (script.textContent ?? '').matchAll(
      /\.load\(["']((?:assignment|exp|exam|MOOC|pages\/contest)\/mainActive[A-Za-z]+\.jsp)["']/g,
    ))
      fragments.add(`/${match[1]}`);
  }
  for (const path of fragments) {
    const part = await request(path);
    extract(part.doc, part.url);
  }
  // Read the full lists too, so future assignments need not already appear on the active dashboard.
  const tabs = [...main.doc.querySelectorAll('a[href]')]
    .map((link) => link.getAttribute('href')!)
    .filter((href) => /^\/includes\/redirect\.jsp\?tab=-(?:2|3|7)$/.test(href));
  for (const tab of new Set(tabs)) {
    const first = await request(tab);
    const queue = [first];
    for (let index = 0; index < queue.length; index++) {
      const page = queue[index]!;
      extract(page.doc, page.url);
      const candidates = [...page.doc.querySelectorAll('a[href]')]
        .map((link) => canonical(link.getAttribute('href')!, page.url))
        .filter((url): url is string => !!url);
      const pagination = [...page.doc.querySelectorAll('.pagination a[href]')]
        .map((link) => new URL(link.getAttribute('href')!, page.url))
        .filter(
          (url) =>
            url.origin === origin &&
            url.pathname === new URL(page.url).pathname &&
            !/do|submit|delete|token/i.test(url.search),
        );
      for (const url of [...candidates, ...pagination.map((url) => url.href)]) {
        if (visited.has(url)) continue;
        if (visited.size >= 500) throw new Error('课程页面超过扫描上限，未标记为完整同步。');
        visited.add(url);
        queue.push(await request(url));
      }
    }
  }
  return { title: course.name, url: main.url, loginRequired: false, rows };
}
