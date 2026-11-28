import { AppWindow, ArrowUpRight, Check, LogIn, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { Task, ViewState, SyncProgress } from '../../shared/model';
import { dueLabel, sortByDeadline } from '../../shared/priority';
import { isUpcomingTask } from '../../shared/visibility';
import { IconButton } from './components';

const formatDate = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function DesktopWidget({
  state,
  now,
  syncing,
  progress,
  changingMode,
  onApp,
  onAdd,
  onSync,
  onLogin,
  onEdit,
  onComplete,
  onDelete,
  onOpen,
}: {
  state: ViewState;
  now: number;
  syncing: boolean;
  progress: SyncProgress | null;
  changingMode: boolean;
  onApp: () => void;
  onAdd: () => void;
  onSync: () => void;
  onLogin: () => void;
  onEdit: (task: Task) => void;
  onComplete: (task: Task) => void;
  onDelete: (task: Task) => void;
  onOpen: (task: Task) => void;
}) {
  const tasks = sortByDeadline(state.tasks.filter((task) => isUpcomingTask(task, now)));
  const source = state.sources[0];
  const expired = source?.sessionStatus === 'expired';
  const offline = source?.sessionStatus === 'offline';
  return (
    <section className="widget-content" aria-label="桌面任务列表">
      <header className="widget-header">
        <strong>
          待办<span>{tasks.length}</span>
        </strong>
        <div>
          <IconButton label="添加任务" onClick={onAdd}>
            <Plus size={18} />
          </IconButton>
          <button
            className="icon-button"
            title="切回 App 模式"
            aria-label="切回 App 模式"
            disabled={changingMode}
            onClick={onApp}
          >
            <AppWindow size={16} />
          </button>
        </div>
      </header>
      {state.testMode && <span className="widget-test-label">示例数据 · 测试环境</span>}
      <div className="widget-list">
        {tasks.length ? (
          tasks.map((task) => (
            <article className="widget-task" key={task.id} data-task-id={task.id}>
              <button
                className="check-button"
                aria-label={`完成 ${task.title}`}
                onClick={() => onComplete(task)}
              >
                <Check size={12} />
              </button>
              <div className="widget-task-body">
                <span className="widget-course">{task.course || '个人事项'}</span>
                <button className="widget-task-title" onClick={() => onEdit(task)}>
                  {task.title}
                </button>
                <div className="widget-task-time">
                  <span>{task.dueAt ? formatDate.format(new Date(task.dueAt)) : '时间待定'}</span>
                  <time dateTime={task.dueAt ?? undefined}>{dueLabel(task.dueAt, now)}</time>
                </div>
              </div>
              <div className="widget-row-actions">
                {task.sourceUrl && (
                  <IconButton label={`查看 ${task.title} 的网页`} onClick={() => onOpen(task)}>
                    <ArrowUpRight size={13} />
                  </IconButton>
                )}
                <IconButton label={`删除 ${task.title}`} onClick={() => onDelete(task)}>
                  <Trash2 size={12} />
                </IconButton>
              </div>
            </article>
          ))
        ) : (
          <div className="widget-empty">
            暂无待办<button onClick={onAdd}>添加任务</button>
          </div>
        )}
      </div>
      <footer className="widget-footer">
        <div className="widget-sync-status" role="status">
          <span
            className={`status-dot ${expired || offline ? 'amber' : source?.sessionStatus === 'active' ? 'connected' : ''}`}
          />
          {syncing
            ? progress
              ? `${progress.completed}/${progress.total} ${progress.course}`
              : '正在同步…'
            : expired
              ? '登录已失效'
              : offline
                ? '网络连接中断，稍后重试'
                : source?.lastError
                  ? '部分事项需要核对'
                  : source?.lastSyncedAt
                    ? '已同步'
                    : '尚未连接希冀'}
        </div>
        <div className="widget-footer-actions">
          <button disabled={syncing} onClick={onSync}>
            <RefreshCw size={13} className={syncing ? 'spinning' : ''} />
            同步希冀
          </button>
          <button disabled={syncing} className={expired ? 'needs-login' : ''} onClick={onLogin}>
            <LogIn size={13} />
            登录账号
          </button>
        </div>
      </footer>
    </section>
  );
}
