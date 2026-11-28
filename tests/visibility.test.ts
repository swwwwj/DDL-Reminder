import { describe, it, expect } from 'vitest';
import { initialState, taskSchema } from '../src/shared/model';
import { isUpcomingTask } from '../src/shared/visibility';
import { reconcile } from '../src/main/reconcile';

const now = Date.parse('2026-11-27T12:00:00.000Z');
function sample() {
  return taskSchema.parse({
    id: '55f073c3-8e2d-4354-9b35-5fa5530353d9',
    title: '示例任务',
    course: '示例课程',
    dueAt: '2026-11-29T15:59:00.000Z',
    importance: 'normal',
    estimatedHours: 0,
    notes: '',
    completed: false,
    source: 'web',
    sourceId: null,
    sourceKey: null,
    sourceUrl: null,
    evidence: '',
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
  });
}
describe('upcoming-only lists', () => {
  it('excludes expired tasks and the exact deadline boundary', () => {
    const task = sample();
    expect(isUpcomingTask(task, now)).toBe(true);
    task.dueAt = new Date(now).toISOString();
    expect(isUpcomingTask(task, now)).toBe(false);
    task.dueAt = '2026-11-20T00:00:00.000Z';
    expect(isUpcomingTask(task, now)).toBe(false);
  });
  it('does not show website rows without a course or exact date', () => {
    const task = sample();
    task.course = '';
    expect(isUpcomingTask(task, now)).toBe(false);
    task.course = '示例课程';
    task.dueAt = null;
    expect(isUpcomingTask(task, now)).toBe(false);
    task.source = 'manual';
    expect(isUpcomingTask(task, now)).toBe(true);
  });
  it('reactivates unchanged tasks after a complete account scan', () => {
    const state = initialState();
    const task = sample();
    const source = {
      id: task.id,
      name: '希冀账号',
      url: 'https://cslabcg.whu.edu.cn/',
      course: '',
      enabled: true,
      lastSyncedAt: null,
      lastError: null,
      lastCount: 0,
      sessionStatus: 'unknown' as const,
      sessionCheckedAt: null,
    };
    task.sourceId = source.id;
    task.sourceKey = 'business-id';
    task.archived = true;
    state.tasks.push(task);
    reconcile(
      state,
      source,
      [
        {
          key: 'business-id',
          title: task.title,
          course: task.course,
          dueAt: task.dueAt,
          evidence: task.evidence,
          url: 'https://cslabcg.whu.edu.cn/assignment/index.jsp?courseID=1&assignID=2',
        },
      ],
      new Date(now).toISOString(),
    );
    expect(isUpcomingTask(state.tasks[0]!, now)).toBe(true);
    expect(state.tasks).toHaveLength(1);
  });
});
