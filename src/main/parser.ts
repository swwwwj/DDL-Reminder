import { createHash } from 'node:crypto';
import type { Candidate, PageSnapshot } from '../shared/model';

/** Parse explicit portal deadlines in China Standard Time; never invent a missing time. */
export function parseDeadline(text: string): string | null {
  const label =
    /(?:截止(?:时间|日期)?|结束(?:时间|日期)?|提交期限|deadline|due\s*(?:date|at)?)[：:\s]*/i.exec(
      text,
    );
  if (!label) return null;
  const tail = text.slice(label.index + label[0].length, label.index + label[0].length + 120);
  const date =
    /(20\d{2})[年/.-](\d{1,2})[月/.-](\d{1,2})日?\s*(?:[（(][^）)]*[）)]\s*)?(\d{1,2})[：:](\d{2})(?:[：:](\d{2}))?/.exec(
      tail,
    );
  if (!date) return null;
  const [, y, m, d, h, min, sec = '00'] = date;
  const parts = [y, m, d, h, min, sec].map(Number);
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = parts;
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) return null;
  const value = new Date(Date.UTC(year, month - 1, day, hour - 8, minute, second));
  const china = new Date(value.getTime() + 8 * 3_600_000);
  if (china.getUTCMonth() !== month - 1 || china.getUTCDate() !== day) return null;
  return value.toISOString();
}

export function parseSnapshot(snapshot: PageSnapshot, course: string): Candidate[] {
  if (snapshot.loginRequired) throw new Error('登录已失效，请打开希冀窗口重新登录后再同步。');
  const candidates = new Map<string, Candidate>();
  for (const row of snapshot.rows) {
    if (!/(?:截止|结束时间|提交期限|deadline|due\s*(?:date|at))/i.test(row.text)) continue;
    const title = row.title.trim().slice(0, 200);
    if (!title || /^(?:登录|退出|首页)$/.test(title)) continue;
    const identity = `${row.url || snapshot.url}\n${title}`;
    const key = createHash('sha256').update(identity).digest('hex');
    candidates.set(key, {
      key,
      title,
      course,
      dueAt: parseDeadline(row.text),
      evidence: row.text.slice(0, 4000),
      url: row.url || snapshot.url,
    });
  }
  return [...candidates.values()];
}

/** Serialized into an isolated Chromium world. Keep this function self-contained. */
export function collectPage(): PageSnapshot {
  const bodyText = document.body.innerText;
  const loginRequired =
    !!document.querySelector('input[type="password"]') && /登录|login/i.test(bodyText);
  const containers = [
    ...document.querySelectorAll(
      'tr, [data-task], .assignment, .homework, .task-item, .list-group-item, .card, article, li',
    ),
  ];
  const rows: PageSnapshot['rows'] = [];
  const seen = new Set<string>();
  for (const element of containers) {
    let text = (element as HTMLElement).innerText?.trim();
    if (element.tagName === 'TR') {
      if (element.querySelector('th')) continue;
      const table = element.closest('table');
      const header = table?.querySelector('thead tr') ?? table?.querySelector('tr');
      const isHeader =
        header &&
        !header.querySelector('a[href]') &&
        !/20\d{2}[年/.-]\d/.test(header.textContent ?? '') &&
        /截止|结束时间|提交期限|deadline/i.test(header.textContent ?? '');
      if (isHeader && header !== element) {
        const labels = [...header.children].map((cell) => cell.textContent?.trim() ?? '');
        const values = [...element.children].map(
          (cell) => (cell as HTMLElement).innerText?.trim() ?? '',
        );
        text = values.map((value, index) => `${labels[index] ?? ''}：${value}`).join('\n');
      }
    }
    if (
      !text ||
      text.length > 4000 ||
      !/(截止|结束时间|提交期限|deadline|due\s*(date|at))/i.test(text)
    )
      continue;
    // Read the smallest matching item rather than merging an entire parent list.
    if (
      [...element.children].some(
        (child) =>
          /截止|结束时间|提交期限/i.test((child as HTMLElement).innerText ?? '') &&
          child.querySelector('tr, li, .card, .task-item'),
      )
    )
      continue;
    const link = element.querySelector<HTMLAnchorElement>('a[href]:not([href^="javascript:"])');
    const heading = element.querySelector('h1,h2,h3,h4,h5,.title,.name');
    const title = (
      heading?.textContent ||
      link?.textContent ||
      text.split(/\n|截止|结束时间/)[0] ||
      ''
    ).trim();
    const url = link?.href?.startsWith('https:') ? link.href : location.href;
    const identity = `${url}\n${title}`;
    if (seen.has(identity)) continue;
    seen.add(identity);
    rows.push({ text, title, url });
  }
  // Detail pages often have no list item wrapper.
  if (
    !rows.length &&
    !loginRequired &&
    bodyText.length < 16000 &&
    /截止|结束时间|提交期限|deadline/i.test(bodyText)
  ) {
    const title =
      document.querySelector('h1,h2,h3,.assignment-title')?.textContent?.trim() || document.title;
    rows.push({ text: bodyText.slice(0, 4000), title, url: location.href });
  }
  return { title: document.title, url: location.href, loginRequired, rows: rows.slice(0, 300) };
}
