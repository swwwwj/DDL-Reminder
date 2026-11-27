import { createHash } from 'node:crypto';
import type { Candidate, PageSnapshot } from '../shared/model';

/** Parse explicit portal deadlines in China Standard Time; never invent a missing time. */
export function parseDeadline(text: string): string | null {
  const date =
    '(20\\d{2})[年/.-](\\d{1,2})[月/.-](\\d{1,2})日?\\s*(?:[（(][^）)]*[）)]\\s*)?(\\d{1,2})[：:](\\d{2})(?:[：:](\\d{2}))?';
  const range = new RegExp(
    '(?:作业时间|考试时间|实验时间|起止时间|比赛时间|开放时间)[：:\\s]*' +
      date +
      '\\s*(?:至|到|~|～|—|–|-)\\s*' +
      date,
  ).exec(text);
  const explicit = new RegExp(
    '(?:截止(?:时间|日期)?|结束(?:时间|日期)?|提交期限|deadline|due\\s*(?:date|at)?)[：:\\s]*' +
      date,
    'i',
  ).exec(text);
  const parts = range ? range.slice(7, 13) : explicit?.slice(1, 7);
  if (!parts) return null;
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = parts.map((part) =>
    Number(part ?? 0),
  );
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
    if (
      !/(?:截止|结束时间|作业时间|考试时间|起止时间|比赛时间|提交期限|deadline|due\s*(?:date|at))/i.test(
        row.text,
      )
    )
      continue;
    const title = row.title.trim().slice(0, 200);
    if (!title || /^(?:登录|退出|首页)$|专业课一体化平台/.test(title)) continue;
    const identity = /[?&](?:assignID|examID|contestID|moocID)=/i.test(row.url)
      ? row.url
      : `${row.url || snapshot.url}\n${title}`;
    const key = createHash('sha256').update(identity).digest('hex');
    candidates.set(key, {
      key,
      title,
      course,
      dueAt: parseDeadline(row.text),
      evidence: row.text.slice(0, 4000),
      url: row.url || snapshot.url,
      submissionStatus: row.submissionStatus ?? 'unknown',
    });
  }
  return [...candidates.values()];
}
