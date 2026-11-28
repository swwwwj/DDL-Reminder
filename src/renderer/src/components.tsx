import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X, ArrowUpRight, Clock3, Flag, Globe2, PencilLine, Trash2, Check } from 'lucide-react';
import type { Task, TaskInput } from '../../shared/model';
import { dueLabel } from '../../shared/priority';

export function IconButton({
  label,
  children,
  onClick,
  className = '',
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      className={`icon-button ${className}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [inputError, setInputError] = useState('');
  useEffect(() => {
    const dialog = ref.current;
    let active = true;
    // A child of Explorer cannot reliably receive keyboard/IME focus. Prepare the
    // native input window before showModal chooses its initial focused control.
    void window.desktop
      .setDialogOpen(true)
      .then(() => {
        if (active) {
          dialog?.showModal();
          dialog?.querySelector<HTMLInputElement>('input[name="title"]')?.focus();
        }
      })
      .catch(() => {
        if (active) {
          setInputError('无法准备输入窗口，请切回 App 模式后重试。');
          dialog?.showModal();
        }
      });
    return () => {
      active = false;
      dialog?.close();
      void window.desktop.setDialogOpen(false).catch(() => undefined);
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      aria-labelledby="dialog-title"
    >
      <header className="dialog-header">
        <div>
          <span className="eyebrow">MAKE ROOM FOR WHAT MATTERS</span>
          <h2 id="dialog-title">{title}</h2>
        </div>
        <IconButton label="关闭对话框" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </header>
      {inputError ? (
        <p role="alert" className="error-text">
          {inputError}
        </p>
      ) : (
        children
      )}
    </dialog>
  );
}

export function TaskCard({
  task,
  now,
  onToggle,
  onEdit,
  onDelete,
  onOpen,
}: {
  task: Task;
  now: number;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpen: () => void;
}) {
  const hours = task.dueAt ? (Date.parse(task.dueAt) - now) / 3_600_000 : Infinity;
  const urgent = hours < 24 && !task.completed;
  return (
    <article className={`task-card ${task.completed ? 'completed' : ''} ${urgent ? 'urgent' : ''}`}>
      <button
        className="check-button"
        aria-label={`${task.completed ? '恢复' : '完成'} ${task.title}`}
        aria-pressed={task.completed}
        onClick={onToggle}
      >
        {task.completed && <Check size={14} />}
      </button>
      <div className="task-content">
        <div className="task-meta">
          <span className="course-label">{task.course || '个人事项'}</span>
          <span className="source-label">
            {task.source === 'web' ? (
              <>
                <Globe2 size={11} />
                希冀同步
              </>
            ) : (
              <>
                <PencilLine size={11} />
                手动添加
              </>
            )}
          </span>
          {task.source === 'web' && !task.completed && (
            <span className="source-label">
              {task.submissionStatus === 'partial'
                ? '部分题目已提交'
                : task.submissionStatus === 'unknown'
                  ? '提交状态待核对'
                  : '未提交'}
            </span>
          )}
          {task.importance !== 'normal' && (
            <span className="flag-label">
              <Flag size={11} />
              {task.importance === 'critical' ? '非常重要' : '重要'}
            </span>
          )}
        </div>
        <button className="task-title" onClick={onEdit}>
          {task.title}
        </button>
        <div className="task-bottom">
          <span className={`deadline ${urgent ? 'warning' : ''}`}>
            <Clock3 size={12} />
            {task.dueAt
              ? new Intl.DateTimeFormat('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                }).format(new Date(task.dueAt))
              : '待补充截止时间'}
          </span>
          {task.estimatedHours > 0 && <span>预计 {task.estimatedHours} 小时</span>}
        </div>
      </div>
      <div className="task-side">
        <span className={`due-pill ${urgent ? 'warning' : ''}`}>
          {task.completed ? '已完成' : dueLabel(task.dueAt, now)}
        </span>
        <div className="task-actions">
          {task.sourceUrl && (
            <IconButton label={`查看 ${task.title} 的网页`} onClick={onOpen}>
              <ArrowUpRight size={15} />
            </IconButton>
          )}
          <IconButton label={`编辑 ${task.title}`} onClick={onEdit}>
            <PencilLine size={14} />
          </IconButton>
          <IconButton label={`删除 ${task.title}`} onClick={onDelete}>
            <Trash2 size={14} />
          </IconButton>
        </div>
      </div>
    </article>
  );
}

function localDateTime(value: string | null): string {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
  return parts.replace(' ', 'T');
}

export function TaskForm({
  task,
  minimal = false,
  onSave,
  onClose,
}: {
  task?: Task;
  minimal?: boolean;
  onSave: (input: TaskInput, id?: string) => Promise<void>;
  onClose: () => void;
}) {
  const [unknown, setUnknown] = useState(task ? !task.dueAt : false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Dialog title={task ? '编辑这件事' : '添加一件重要的事'} onClose={onClose}>
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setBusy(true);
          setError('');
          try {
            const due = String(data.get('dueAt') || '');
            await onSave(
              {
                title: String(data.get('title')),
                course: String(data.get('course')),
                dueAt: unknown ? null : new Date(`${due}:00+08:00`).toISOString(),
                importance: (data.get('importance') ??
                  task?.importance ??
                  'normal') as TaskInput['importance'],
                estimatedHours: Number(data.get('hours') ?? task?.estimatedHours ?? 0),
                notes: String(data.get('notes') ?? task?.notes ?? ''),
              },
              task?.id,
            );
            onClose();
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : '保存失败，请重试。');
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          任务名称
          <input
            name="title"
            autoFocus
            required
            maxLength={200}
            defaultValue={task?.title}
            placeholder="有什么需要完成？"
          />
        </label>
        <label>
          课程 / 分类
          <input
            name="course"
            maxLength={100}
            defaultValue={task?.course}
            placeholder="例如：软件工程"
          />
        </label>
        <label>
          截止时间 <span className="field-hint">北京时间 · UTC+8</span>
          <input
            type="datetime-local"
            name="dueAt"
            required={!unknown}
            disabled={unknown}
            defaultValue={localDateTime(task?.dueAt ?? null)}
          />
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={unknown}
            onChange={(event) => setUnknown(event.target.checked)}
          />
          暂不确定截止时间
        </label>
        {!minimal && (
          <div className="form-grid">
            <label>
              重要程度
              <select
                aria-label="重要程度"
                name="importance"
                defaultValue={task?.importance ?? 'normal'}
              >
                <option value="normal">普通</option>
                <option value="high">重要</option>
                <option value="critical">非常重要</option>
              </select>
            </label>
            <label>
              预计耗时（小时）
              <input
                type="number"
                name="hours"
                min="0"
                max="1000"
                step="0.5"
                defaultValue={task?.estimatedHours ?? 0}
              />
            </label>
          </div>
        )}
        {!minimal && (
          <label>
            备注
            <textarea
              name="notes"
              rows={3}
              maxLength={5000}
              defaultValue={task?.notes}
              placeholder="提交要求、准备事项……"
            />
          </label>
        )}
        {task?.source === 'web' && (
          <p className="notice">
            网页再次同步时会更新标题和截止时间；重要程度、耗时、备注和完成状态由你管理。
          </p>
        )}
        {!minimal && task?.evidence && (
          <details className="evidence">
            <summary>查看识别原文</summary>
            <p>{task.evidence}</p>
          </details>
        )}
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        <footer className="dialog-footer">
          <button type="button" className="button secondary" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? '正在保存…' : '保存任务'}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
