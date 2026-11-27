import type { Task } from './model';

/** Website tasks must have a concrete course and an explicit, future deadline. */
export function isUpcomingTask(task: Task, now: number): boolean {
  if (task.archived || task.completed) return false;
  if (task.dueAt && Date.parse(task.dueAt) <= now) return false;
  if (task.source === 'web') {
    return (
      task.submissionStatus !== 'submitted' &&
      !!task.course &&
      !!task.dueAt &&
      !/专业课一体化平台|^首页$/.test(task.title)
    );
  }
  return true;
}
