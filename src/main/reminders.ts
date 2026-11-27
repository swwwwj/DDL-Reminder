import type { AppState, Task } from '../shared/model';

export function pendingReminders(
  state: AppState,
  now: number,
): { task: Task; key: string; label: string }[] {
  if (!state.preferences.notifications) return [];
  const result = [];
  for (const task of state.tasks) {
    if (task.archived || task.completed || task.submissionStatus === 'submitted' || !task.dueAt)
      continue;
    const remaining = Date.parse(task.dueAt) - now;
    if (remaining < -24 * 3_600_000 || remaining > 24 * 3_600_000) continue;
    const stage = remaining <= 0 ? 'due' : remaining <= 3_600_000 ? 'hour' : 'day';
    const key = `${task.id}:${task.dueAt}:${stage}`;
    if (!state.notificationLedger[key])
      result.push({
        task,
        key,
        label:
          stage === 'due'
            ? '已到截止时间'
            : stage === 'hour'
              ? '将在一小时内截止'
              : '将在一天内截止',
      });
  }
  return result;
}
