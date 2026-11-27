import { randomUUID } from 'node:crypto';
import type { AppState, Candidate, Source } from '../shared/model';

export function reconcile(
  state: AppState,
  source: Source,
  candidates: Candidate[],
  now: string,
): void {
  for (const item of candidates) {
    const existing = state.tasks.find(
      (task) => task.sourceId === source.id && task.sourceKey === item.key,
    );
    if (existing) {
      existing.archived = false;
      existing.course = item.course;
      // Website submission and the user's checkbox are independent state machines.
      if (item.submissionStatus && item.submissionStatus !== 'unknown') {
        existing.submissionStatus = item.submissionStatus;
        existing.submissionCheckedAt = now;
      }
      // Missing data must never erase a previously known deadline.
      const dueAt = item.dueAt ?? existing.dueAt;
      if (
        existing.title !== item.title ||
        existing.dueAt !== dueAt ||
        existing.evidence !== item.evidence
      ) {
        Object.assign(existing, {
          title: item.title,
          dueAt,
          evidence: item.evidence,
          sourceUrl: item.url,
          updatedAt: now,
          archived: false,
          course: item.course,
        });
      }
    } else {
      state.tasks.push({
        id: randomUUID(),
        title: item.title,
        course: item.course,
        dueAt: item.dueAt,
        importance: 'normal',
        estimatedHours: 0,
        notes: '',
        completed: false,
        source: 'web',
        sourceId: source.id,
        sourceKey: item.key,
        sourceUrl: item.url,
        evidence: item.evidence,
        createdAt: now,
        updatedAt: now,
        archived: false,
        submissionStatus: item.submissionStatus ?? 'unknown',
        submissionCheckedAt:
          item.submissionStatus && item.submissionStatus !== 'unknown' ? now : null,
        completedAt: null,
      });
    }
  }
}
