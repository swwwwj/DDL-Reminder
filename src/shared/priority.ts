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
  const remaining = Date.parse(dueAt) - now;
  if (remaining <= 0) return '已截止';
  const seconds = Math.ceil(remaining / 1000);
  if (seconds < 60) return `${seconds} 秒后`;
  const minutes = Math.ceil(seconds / 60);
  if (seconds < 3600) return `${minutes} 分钟后`;
  const hours = Math.floor(seconds / 3600);
  if (hours < 24) return `${hours} 小时 ${Math.floor((seconds % 3600) / 60)} 分后`;
  return `${Math.floor(hours / 24)} 天 ${hours % 24} 小时后`;
}

export function sortByDeadline(tasks: Task[]): Task[] {
  return [...tasks].sort(
    (a, b) =>
      (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}
