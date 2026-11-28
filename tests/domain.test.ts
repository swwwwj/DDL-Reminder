import { describe, expect, it } from 'vitest';
import { initialState, taskInputSchema, type Task } from '../src/shared/model';
import { parseDeadline, parseSnapshot } from '../src/main/parser';
import { reconcile } from '../src/main/reconcile';
import { pendingReminders } from '../src/main/reminders';
import { dueLabel, sortByDeadline, sortTasks } from '../src/shared/priority';

const now = '2026-11-27T08:00:00.000Z';
const source = {
  id: '1a20815d-8d6b-4e90-a9ce-c32d7ef30e9e',
  name: '软件工程',
  url: 'https://cslabcg.whu.edu.cn/homework.jsp',
  course: '软件工程',
  enabled: true,
  lastSyncedAt: null,
  lastError: null,
  lastCount: 0,
  sessionStatus: 'unknown' as const,
  sessionCheckedAt: null,
};
const snapshot = {
  title: '作业',
  url: source.url,
  loginRequired: false,
  rows: [
    {
      title: '需求规格说明书',
      text: '需求规格说明书\n开始时间：2026/11/20 08:00\n截止时间：2026/11/30 23:59',
      url: `${source.url}?id=1`,
    },
  ],
};
function task(overrides: Partial<Task> = {}): Task {
  return {
    id: '55f073c3-8e2d-4354-9b35-5fa5530353d9',
    title: '需求规格说明书',
    course: '软件工程',
    dueAt: '2026-11-28T08:00:00.000Z',
    importance: 'normal',
    estimatedHours: 0,
    notes: '',
    completed: false,
    source: 'manual',
    sourceId: null,
    sourceKey: null,
    sourceUrl: null,
    evidence: '',
    createdAt: now,
    updatedAt: now,
    archived: false,
    submissionStatus: 'unknown',
    submissionCheckedAt: null,
    completedAt: null,
    ...overrides,
  };
}
describe('portal deadline extraction', () => {
  it.each([' - ', ' 至 '])('uses the end of an assignment period (%s)', (separator) => {
    expect(parseDeadline(`作业时间：2026-11-20 08:00:00${separator}2026-12-19 23:59:00`)).toBe(
      '2026-12-19T15:59:00.000Z',
    );
  });
  it('does not borrow a later date when the deadline is ambiguous', () => {
    expect(parseDeadline('截止时间：下周五\n创建时间：2026-12-01 08:00')).toBeNull();
  });
  it('rejects a whole page masquerading as an assignment', () => {
    expect(
      parseSnapshot(
        {
          ...snapshot,
          rows: [{ ...snapshot.rows[0]!, title: '武汉大学计算机学院专业课一体化平台' }],
        },
        '',
      ),
    ).toEqual([]);
  });
  it('uses the deadline rather than the start time and applies UTC+8', () => {
    expect(parseSnapshot(snapshot, source.course)[0]?.dueAt).toBe('2026-11-30T15:59:00.000Z');
  });
  it.each([
    '截止日期：2026/11/30',
    '下周五前交',
    '截止时间：2026/02/30 23:59',
    '截止时间：2026/11/30 25:00',
    '开始时间：2026/11/30 23:59',
  ])('does not fabricate a deadline for %s', (text) => {
    expect(parseDeadline(text)).toBeNull();
  });
  it('retains an explicit task with an ambiguous date for review', () => {
    const result = parseSnapshot(
      {
        ...snapshot,
        rows: [{ ...snapshot.rows[0]!, text: '论文\n截止时间：下周五', title: '论文' }],
      },
      '写作',
    );
    expect(result[0]?.dueAt).toBeNull();
  });
  it('reports authentication expiration rather than returning an empty list', () => {
    expect(() => parseSnapshot({ ...snapshot, loginRequired: true }, '')).toThrow(/登录/);
  });
});
describe('synchronization reconciliation', () => {
  it('is idempotent and handles an extension without resetting user progress', () => {
    const state = initialState();
    const first = parseSnapshot(snapshot, source.course);
    reconcile(state, source, first, now);
    reconcile(state, source, first, now);
    expect(state.tasks).toHaveLength(1);
    const existing = state.tasks[0]!;
    existing.completed = true;
    existing.importance = 'critical';
    existing.notes = '保留备注';
    const next = parseSnapshot(
      { ...snapshot, rows: [{ ...snapshot.rows[0]!, text: '截止时间：2026/12/05 20:00' }] },
      source.course,
    );
    reconcile(state, source, next, now);
    expect(state.tasks[0]).toMatchObject({
      dueAt: '2026-12-05T12:00:00.000Z',
      completed: true,
      importance: 'critical',
      notes: '保留备注',
    });
  });
  it('does not remove existing deadlines or tasks on incomplete reads', () => {
    const state = initialState();
    const items = parseSnapshot(snapshot, source.course);
    reconcile(state, source, items, now);
    reconcile(state, source, [{ ...items[0]!, dueAt: null }], now);
    reconcile(state, source, [], now);
    expect(state.tasks).toHaveLength(1);
    expect(state.tasks[0]?.dueAt).toBe('2026-11-30T15:59:00.000Z');
  });
});
describe('priority and reminders', () => {
  it('includes work duration in urgency and places finished work last', () => {
    const short = task({ id: 'short', dueAt: '2026-11-29T08:00:00.000Z' });
    const long = task({ id: 'long', dueAt: '2026-11-29T08:00:00.000Z', estimatedHours: 45 });
    const done = task({ id: 'done', completed: true });
    expect(sortTasks([short, done, long], Date.parse(now)).map((item) => item.id)).toEqual([
      'long',
      'short',
      'done',
    ]);
  });
  it('deduplicates reminder stages but sends a new reminder after an extension', () => {
    const state = initialState();
    state.tasks = [task()];
    const first = pendingReminders(state, Date.parse(now));
    expect(first).toHaveLength(1);
    state.notificationLedger[first[0]!.key] = now;
    expect(pendingReminders(state, Date.parse(now))).toHaveLength(0);
    state.tasks[0]!.dueAt = '2026-11-27T09:00:00.000Z';
    expect(pendingReminders(state, Date.parse(now))).toHaveLength(1);
    state.tasks[0]!.completed = true;
    expect(pendingReminders(state, Date.parse(now))).toHaveLength(0);
  });
  it('rejects invalid user input at the process boundary', () => {
    expect(taskInputSchema.safeParse({ ...task(), title: '   ' }).success).toBe(false);
    expect(taskInputSchema.safeParse({ ...task(), estimatedHours: -1 }).success).toBe(false);
  });
});

describe('wall clock deadlines', () => {
  it('recomputes remaining time from the absolute deadline', () => {
    const due = Date.parse(now) + 65_000;
    expect(dueLabel(new Date(due).toISOString(), Date.parse(now))).toBe('2 分钟后');
    expect(dueLabel(new Date(due).toISOString(), Date.parse(now) + 11_000)).toBe('54 秒后');
    expect(dueLabel(new Date(due).toISOString(), due)).toBe('已截止');
  });
  it('sorts timestamps across offsets and puts undated tasks last', () => {
    const items = [
      task({ id: 'later', dueAt: '2026-12-01T10:00:00+08:00' }),
      task({ id: 'unknown', dueAt: null }),
      task({ id: 'earlier', dueAt: '2026-12-01T01:00:00Z' }),
    ];
    expect(sortByDeadline(items).map((item) => item.id)).toEqual(['earlier', 'later', 'unknown']);
  });
});
