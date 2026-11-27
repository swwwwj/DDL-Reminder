import type { Task } from './model';

const HOUR = 3_600_000;
export function urgency(task: Task, now = Date.now()): number {
  if (task.completed) return -Infinity;
  const importance = { normal: 0, high: 18, critical: 36 }[task.importance];
  if (!task.dueAt) return 10 + importance;
  const hours = (Date.parse(task.dueAt) - now) / HOUR;
  const slack = hours - task.estimatedHours;
  return importance + (hours < 0 ? 120 : 90 / (1 + Math.max(0, slack) / 12));
}
export function sortTasks(tasks: Task[], now = Date.now()): Task[] {
  return [...tasks].sort(
    (a, b) =>
      urgency(b, now) - urgency(a, now) ||
      (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999') ||
      a.createdAt.localeCompare(b.createdAt),
  );
}
export function dueLabel(dueAt: string | null, now = Date.now()): string {
  if (!dueAt) return '时间待确认';
  const minutes = Math.ceil((Date.parse(dueAt) - now) / 60_000);
  if (minutes < 0) return `已逾期 ${Math.max(1, Math.ceil(-minutes / 1440))} 天`;
  if (minutes < 60) return `${minutes} 分钟后`;
  if (minutes < 1440) return `${Math.ceil(minutes / 60)} 小时后`;
  return `${Math.ceil(minutes / 1440)} 天后`;
}
