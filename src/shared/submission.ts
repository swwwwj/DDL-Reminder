import type { SubmissionStatus } from './model';

/** Aggregate explicit submission cells; scores alone are never proof of submission. */
export function classifySubmissionRows(rows: string[]): SubmissionStatus {
  if (!rows.length) return 'unknown';
  const states = rows.map((raw) => {
    const text = raw.trim();
    if (/未提交|尚未提交|未作答|未完成|暂无提交/.test(text) || !text || text === '提交')
      return 'no';
    if (
      /初次提交时间|首次提交时间|最近(?:一次)?提交时间|最后一次修改时间|已提交|提交成功|已完成|已通过|等待评阅|等待批改|已评阅|已批改|Accepted/i.test(
        text,
      )
    )
      return 'yes';
    return 'unknown';
  });
  if (states.every((state) => state === 'yes')) return 'submitted';
  if (states.some((state) => state === 'yes')) return 'partial';
  if (states.every((state) => state === 'no')) return 'not-submitted';
  return 'unknown';
}
