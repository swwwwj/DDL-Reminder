import { describe, expect, it } from 'vitest';
import { classifySubmissionRows } from '../src/shared/submission';
import { initialState, taskSchema } from '../src/shared/model';
import { reconcile } from '../src/main/reconcile';
import { isUpcomingTask } from '../src/shared/visibility';

const now = '2026-11-27T12:00:00.000Z';
const source = {
  id: '55f073c3-8e2d-4354-9b35-5fa5530353d9',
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
const candidate = {
  key: 'assignment-1',
  title: '示例课程作业',
  course: '示例课程',
  dueAt: '2026-12-01T00:00:00.000Z',
  evidence: '',
  url: 'https://cslabcg.whu.edu.cn/assignment/index.jsp?courseID=1&assignID=1',
};

describe('website submissions', () => {
  it('recognizes the actual portal timestamp format for every question', () => {
    expect(
      classifySubmissionRows(
        Array(9).fill('初次提交时间: 2026-11-18 09:16:51 最后一次修改时间: 2026-11-18 09:16:51'),
      ),
    ).toBe('submitted');
  });
  it('keeps partially submitted homework in the todo list', () => {
    expect(classifySubmissionRows(['初次提交时间: 2026-11-18 09:16:51', '未提交'])).toBe('partial');
    expect(classifySubmissionRows(['未提交', '提交'])).toBe('not-submitted');
  });
  it('does not interpret scores or missing rows as completion', () => {
    expect(classifySubmissionRows(['100.00'])).toBe('unknown');
    expect(classifySubmissionRows([])).toBe('unknown');
  });
});

describe('manual completion is independent of website state', () => {
  it('excludes an automatically submitted task without increasing manual completions', () => {
    const state = initialState();
    reconcile(state, source, [{ ...candidate, submissionStatus: 'submitted' }], now);
    expect(state.tasks.filter((task) => task.completed)).toHaveLength(0);
    expect(state.tasks[0]?.completedAt).toBeNull();
    expect(isUpcomingTask(state.tasks[0]!, Date.parse(now))).toBe(false);
  });
  it('preserves a manual checkbox and its timestamp across repeated sync and reopening', () => {
    const state = initialState();
    reconcile(state, source, [{ ...candidate, submissionStatus: 'not-submitted' }], now);
    const task = state.tasks[0]!;
    task.completed = true;
    task.completedAt = now;
    for (const status of ['submitted', 'not-submitted', 'unknown'] as const)
      reconcile(
        state,
        source,
        [{ ...candidate, submissionStatus: status }],
        '2026-11-28T12:00:00.000Z',
      );
    expect(state.tasks.filter((task) => task.completed)).toHaveLength(1);
    expect(task.completedAt).toBe(now);
    task.archived = true;
    task.dueAt = '2020-01-01T00:00:00.000Z';
    expect(state.tasks.filter((item) => item.completed)).toHaveLength(1);
  });
  it('uses distinct fields when a completed task is restored from older data', () => {
    const task = taskSchema.parse({
      ...candidate,
      id: source.id,
      notes: '',
      estimatedHours: 0,
      importance: 'normal',
      completed: true,
      source: 'manual',
      sourceId: null,
      sourceKey: null,
      sourceUrl: null,
      createdAt: now,
      updatedAt: now,
    });
    expect(task.completed).toBe(true);
    expect(task.submissionStatus).toBe('unknown');
  });
});
