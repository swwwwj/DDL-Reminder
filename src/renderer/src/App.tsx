import { useEffect, useState } from 'react';
import {
  CalendarDays,
  CalendarRange,
  Layers3,
  CircleCheck,
  Globe2,
  Settings2,
  Plus,
  RefreshCw,
  Search,
  ArrowUpRight,
  PanelLeftClose,
  ChevronRight,
  ListFilter,
  Pin,
  PanelRight,
  Download,
  Upload,
  Check,
  Bell,
  Leaf,
} from 'lucide-react';
import type { Preferences, SyncProgress, Task, ViewState } from '../../shared/model';
import { isUpcomingTask } from '../../shared/visibility';
import { PortalConnection } from './PortalConnection';
import { DesktopWidget } from './DesktopWidget';
import { useWallClock } from './useWallClock';
import { sortByDeadline, sortTasks } from '../../shared/priority';
import { Dialog, IconButton, TaskCard, TaskForm } from './components';

type Page = 'today' | 'week' | 'all' | 'completed' | 'sources' | 'settings';
const navigation = [
  { id: 'today', label: '今日专注', icon: CalendarDays },
  { id: 'week', label: '未来七天', icon: CalendarRange },
  { id: 'all', label: '全部任务', icon: Layers3 },
  { id: 'completed', label: '已完成', icon: CircleCheck },
] as const;
const titles: Record<Page, string> = {
  today: '今日专注',
  week: '未来七天',
  all: '全部任务',
  completed: '已完成',
  sources: '网页连接',
  settings: '偏好设置',
};
function friendlyError(error: unknown): string {
  return (error instanceof Error ? error.message : '操作失败，请重试。')
    .replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
    .slice(0, 500);
}
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'long',
  day: 'numeric',
  weekday: 'long',
});

export function App() {
  const [state, setState] = useState<ViewState | null>(null);
  const [page, setPage] = useState<Page>('today');
  const [query, setQuery] = useState('');
  const now = useWallClock();
  const [changingMode, setChangingMode] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [toast, setToast] = useState('');
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [sort, setSort] = useState<'priority' | 'date'>('priority');
  useEffect(() => {
    if (!window.desktop) {
      setToast('请通过桌面客户端打开 DDL Reminder。');
      return;
    }
    void window.desktop
      .getState()
      .then(setState)
      .catch((error: unknown) => setToast(friendlyError(error)));
    const offState = window.desktop.onState(setState);
    const offSync = window.desktop.onSync(setSyncing);
    const offProgress = window.desktop.onProgress(setProgress);
    return () => {
      offState();
      offSync();
      offProgress();
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  async function run<T>(operation: () => Promise<T>): Promise<T | undefined> {
    try {
      return await operation();
    } catch (error) {
      setToast(friendlyError(error));
      return undefined;
    }
  }
  async function sync() {
    setSyncing(true);
    try {
      const result = await window.desktop.sync();
      setState(result);
      const failed = result.sources.filter((source) => source.enabled && source.lastError);
      setToast(
        failed.length
          ? '部分课程需要检查，请查看账号同步状态。'
          : `已扫描 ${result.sources[0]?.courseCount ?? 0} 门课程，同步完成`,
      );
    } catch (error) {
      setToast(friendlyError(error));
    } finally {
      setSyncing(false);
    }
  }
  const tasks = state?.tasks ?? [];
  const active = tasks.filter((task) => isUpcomingTask(task, now));
  const completedTasks = tasks.filter((task) => task.completed);
  const day = 86_400_000;
  const todayEnd = Date.parse(
    `${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date(now))}T23:59:59+08:00`,
  );
  const dueToday = active.filter((task) => task.dueAt && Date.parse(task.dueAt) <= todayEnd);
  const week = active.filter((task) => task.dueAt && Date.parse(task.dueAt) <= now + 7 * day);
  const awaiting = active.filter((task) => !task.dueAt);
  let visible =
    page === 'completed'
      ? completedTasks
      : page === 'today'
        ? dueToday
        : page === 'week'
          ? week
          : active;
  visible = visible.filter((task) =>
    `${task.title} ${task.course}`.toLowerCase().includes(query.toLowerCase()),
  );
  visible = sort === 'priority' ? sortTasks(visible, now) : sortByDeadline(visible);
  const completed = completedTasks.length;
  const sources = state?.sources ?? [];
  const latest = sources
    .map((source) => source.lastSyncedAt)
    .filter((value): value is string => !!value)
    .sort()
    .at(-1);
  const sourceError = sources.some(
    (source) =>
      source.enabled &&
      (source.lastError ||
        source.sessionStatus === 'expired' ||
        source.sessionStatus === 'offline'),
  );
  const completion =
    active.length + completed ? Math.round((completed / (active.length + completed)) * 100) : 0;
  const renderTask = (task: Task) => (
    <TaskCard
      key={task.id}
      task={task}
      now={now}
      onToggle={() => {
        void run(() => window.desktop.completeTask(task.id, !task.completed));
      }}
      onEdit={() => setEditing(task)}
      onDelete={() => setDeleting(task)}
      onOpen={() => {
        void run(() => window.desktop.openTaskSource(task.id));
      }}
    />
  );

  const desktopMode = state?.preferences.mode === 'desktop';
  async function changeMode(mode: 'app' | 'desktop') {
    setChangingMode(true);
    try {
      setState(await window.desktop.setMode(mode));
    } catch (error) {
      setToast(friendlyError(error));
    } finally {
      setChangingMode(false);
    }
  }

  return (
    <div className={`app-shell ${desktopMode ? 'desktop-widget' : ''}`}>
      {desktopMode && state ? (
        <DesktopWidget
          state={state}
          now={now}
          syncing={syncing}
          progress={progress}
          changingMode={changingMode}
          onApp={() => {
            void changeMode('app');
          }}
          onAdd={() => setEditing('new')}
          onSync={() => {
            void sync();
          }}
          onLogin={() => {
            void run(() => window.desktop.openSource());
          }}
          onEdit={setEditing}
          onDelete={setDeleting}
          onOpen={(task) => {
            void run(() => window.desktop.openTaskSource(task.id));
          }}
          onComplete={(task) => {
            void run(() => window.desktop.completeTask(task.id, true));
          }}
        />
      ) : (
        <>
          <header className="titlebar">
            <div className="traffic-lights">
              <button
                className="red"
                aria-label="隐藏到托盘"
                onClick={() => {
                  void run(() => window.desktop.windowAction('hide'));
                }}
              />
              <button
                className="yellow"
                aria-label="最小化"
                onClick={() => {
                  void run(() => window.desktop.windowAction('minimize'));
                }}
              />
              <button
                className="green"
                aria-label="切换最大化"
                onClick={() => {
                  void run(() => window.desktop.windowAction('maximize'));
                }}
              />
            </div>
            <span className="window-title">
              DDL Reminder {state?.testMode && <span>示例数据 · 测试环境</span>}
            </span>
            <button
              className="titlebar-mode"
              aria-label="切换到桌面模式"
              disabled={changingMode}
              onClick={() => {
                void changeMode('desktop');
              }}
            >
              <PanelRight size={14} />
              桌面模式
            </button>
            <IconButton
              label="切换置顶"
              className={state?.preferences.alwaysOnTop ? 'active' : ''}
              onClick={() => {
                if (state)
                  void run(() =>
                    window.desktop.setPreferences({
                      ...state.preferences,
                      alwaysOnTop: !state.preferences.alwaysOnTop,
                    }),
                  );
              }}
            >
              <Pin size={14} />
            </IconButton>
          </header>
          <div className="workspace">
            <aside className="sidebar">
              <div className="brand">
                <span className="brand-mark">
                  <Layers3 size={21} />
                </span>
                <div>
                  <strong>
                    DDL<span> / </span>
                  </strong>
                  <span className="brand-caption">少一点匆忙，多一点从容</span>
                </div>
              </div>
              <button className="quick-add" onClick={() => setEditing('new')}>
                <Plus size={16} />
                <span>添加任务</span>
                <span className="keycap">＋</span>
              </button>
              <span className="nav-caption">我的计划</span>
              <nav aria-label="任务导航">
                {navigation.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    className={`nav-item ${page === id ? 'selected' : ''}`}
                    onClick={() => {
                      setPage(id);
                      setQuery('');
                    }}
                  >
                    <Icon size={17} />
                    <span>{label}</span>
                    <span className="nav-count">
                      {id === 'today'
                        ? dueToday.length
                        : id === 'week'
                          ? week.length
                          : id === 'all'
                            ? active.length
                            : completed}
                    </span>
                  </button>
                ))}
              </nav>
              <div className="sidebar-divider" />
              <span className="nav-caption">工作空间</span>
              <button
                className={`nav-item ${page === 'sources' ? 'selected' : ''}`}
                onClick={() => setPage('sources')}
              >
                <Globe2 size={17} />
                <span>网页连接</span>
                <span
                  className={`status-dot ${sourceError ? 'amber' : sources.length ? 'connected' : ''}`}
                />
              </button>
              <button
                className={`nav-item ${page === 'settings' ? 'selected' : ''}`}
                onClick={() => setPage('settings')}
              >
                <Settings2 size={17} />
                <span>偏好设置</span>
              </button>
              <div className="sidebar-bottom">
                <div className="quiet-card">
                  <Leaf size={20} />
                  <p>
                    每完成一件小事，
                    <br />
                    都在靠近更好的自己。
                  </p>
                  <span>ONE THING AT A TIME</span>
                </div>
                <div className="profile">
                  <span className="avatar">我</span>
                  <div>
                    <strong>我的桌面</strong>
                    <small>本地存储 · 私人空间</small>
                  </div>
                  <span className="local-dot" />
                </div>
              </div>
            </aside>
            <main className="main-content">
              <div className="page-top">
                <div className="breadcrumb">
                  <span>我的工作空间</span>
                  <ChevronRight size={12} />
                  <strong>{titles[page]}</strong>
                </div>
                <span className="today-date">{dateFormat.format(new Date(now))}</span>
              </div>
              <div className="mobile-nav">
                <select
                  aria-label="切换页面"
                  value={page}
                  onChange={(event) => setPage(event.target.value as Page)}
                >
                  {Object.entries(titles).map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
                <button className="button primary" onClick={() => setEditing('new')}>
                  <Plus size={15} />
                  添加
                </button>
              </div>
              {page === 'sources' ? (
                <PortalConnection
                  source={sources[0]}
                  syncing={syncing}
                  progress={progress}
                  onSync={() => {
                    void sync();
                  }}
                  onLogin={() => {
                    void run(() => window.desktop.openSource());
                  }}
                />
              ) : page === 'settings' && state ? (
                <Settings preferences={state.preferences} run={run} toast={setToast} />
              ) : (
                <>
                  <section className="hero">
                    <div>
                      <span className="eyebrow">
                        <span className="tiny-star">✦</span> A LITTLE FOCUS, A LOT OF POSSIBILITY
                      </span>
                      <h1>
                        {page === 'today' ? (
                          <>
                            把时间，留给<span>重要的事。</span>
                          </>
                        ) : (
                          titles[page]
                        )}
                      </h1>
                      <p>
                        {page === 'today'
                          ? '不必记住所有截止日期。专注眼前这一步就好。'
                          : page === 'week'
                            ? '提前一点准备，让接下来的一周更从容。'
                            : page === 'completed'
                              ? '每一个完成，都值得被看见。'
                              : '所有安排，在这里清晰可见。'}
                      </p>
                    </div>
                    <div className="hero-art" aria-hidden="true">
                      <div className="orbit" />
                      <span className="art-star star-one">✦</span>
                      <div className="calendar-art">
                        <span>NEXT UP</span>
                        <strong>
                          {new Intl.DateTimeFormat('en', {
                            timeZone: 'Asia/Shanghai',
                            day: '2-digit',
                          }).format(new Date(now))}
                        </strong>
                        <div>
                          <i />
                          <i />
                          <i />
                          <i />
                        </div>
                      </div>
                      <span className="art-star star-two">✧</span>
                    </div>
                  </section>
                  <section className="stats" aria-label="任务概览">
                    <button onClick={() => setPage('today')} className="stat-card">
                      <span className="stat-icon lavender">
                        <CalendarDays size={18} />
                      </span>
                      <div>
                        <span>今日待办</span>
                        <strong>
                          {dueToday.length}
                          <small> 件</small>
                        </strong>
                      </div>
                      <ArrowUpRight size={14} />
                    </button>
                    <button onClick={() => setPage('week')} className="stat-card">
                      <span className="stat-icon peach">
                        <ClockIcon />
                      </span>
                      <div>
                        <span>七天内截止</span>
                        <strong>
                          {week.length}
                          <small> 件</small>
                        </strong>
                      </div>
                      <ArrowUpRight size={14} />
                    </button>
                    <button onClick={() => setPage('completed')} className="stat-card">
                      <span className="stat-icon mint">
                        <CircleCheck size={18} />
                      </span>
                      <div>
                        <span>已完成</span>
                        <strong>
                          {completed}
                          <small> 件</small>
                        </strong>
                      </div>
                      <span className="completion-mini">{completion}%</span>
                    </button>
                  </section>
                  <section className="task-section">
                    <header className="section-heading">
                      <div>
                        <h2>
                          {page === 'today' ? '今天，专注这些' : titles[page]}
                          <span className="count-badge">{visible.length}</span>
                        </h2>
                      </div>
                      <button className="button text" onClick={() => setEditing('new')}>
                        <Plus size={15} />
                        新任务
                      </button>
                    </header>
                    <div className="list-toolbar">
                      <div className="list-tabs">
                        <span className="list-tab active">
                          <Layers3 size={13} />
                          任务列表
                        </span>
                      </div>
                      <div className="list-tools">
                        <label className="search-box">
                          <Search size={14} />
                          <input
                            aria-label="搜索任务"
                            placeholder="搜索任务…"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                          />
                        </label>
                        <label className="sort-select">
                          <ListFilter size={14} />
                          <select
                            aria-label="排序方式"
                            value={sort}
                            onChange={(event) => setSort(event.target.value as 'priority' | 'date')}
                          >
                            <option value="priority">优先级</option>
                            <option value="date">截止时间</option>
                          </select>
                        </label>
                      </div>
                    </div>
                    <div className="task-list">
                      {visible.length ? (
                        visible.map(renderTask)
                      ) : (
                        <div className="empty-state">
                          <span className="empty-icon">
                            <CalendarDays size={28} strokeWidth={1.3} />
                          </span>
                          <h3>
                            {query
                              ? '没有找到匹配的任务'
                              : page === 'completed'
                                ? '完成的每一步，会留在这里'
                                : page === 'today' && active.length
                                  ? '今天没有即将截止的任务'
                                  : '给重要的事，留一个位置'}
                          </h3>
                          <p>
                            {query
                              ? '试试其他关键词。'
                              : '连接希冀自动同步，或添加你的第一项任务。'}
                          </p>
                          <div>
                            <button className="button primary" onClick={() => setEditing('new')}>
                              <Plus size={14} />
                              添加任务
                            </button>
                            <button className="button secondary" onClick={() => setPage('sources')}>
                              连接希冀
                              <ArrowUpRight size={14} />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </section>
                  {awaiting.length > 0 && page !== 'completed' && (
                    <button
                      className="review-banner"
                      onClick={() => {
                        setPage('all');
                        setQuery('');
                      }}
                    >
                      <span>
                        <Bell size={15} />有 {awaiting.length} 项任务的截止时间待确认
                      </span>
                      <span>
                        查看任务
                        <ChevronRight size={14} />
                      </span>
                    </button>
                  )}
                  <div className="bottom-note">
                    <button onClick={() => setPage('all')}>
                      查看全部任务
                      <ArrowUpRight size={12} />
                    </button>
                  </div>
                </>
              )}
            </main>
          </div>
          <footer className="statusbar">
            <button onClick={() => setPage('sources')}>
              <span className={`status-dot ${sourceError ? 'amber' : latest ? 'connected' : ''}`} />
              {syncing
                ? '正在读取课程…'
                : sourceError
                  ? '账号同步需要检查'
                  : latest
                    ? `上次同步 ${new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit' }).format(new Date(latest))}`
                    : '希冀账号尚未同步'}
            </button>
            <button
              disabled={syncing || !sources.length}
              onClick={() => {
                void sync();
              }}
            >
              <RefreshCw size={12} className={syncing ? 'spinning' : ''} />
              同步课程
            </button>
          </footer>
        </>
      )}
      {toast && (
        <div className="toast" role="status" onClick={() => setToast('')}>
          {toast}
        </div>
      )}
      {!state && !toast && (
        <div className="loading-indicator" role="status">
          正在打开你的工作空间…
        </div>
      )}
      {editing && (
        <TaskForm
          minimal={desktopMode}
          task={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={async (input, id) => {
            setState(await window.desktop.saveTask(input, id));
            setToast('任务已保存');
          }}
        />
      )}
      {deleting && (
        <Dialog title="删除这项任务？" onClose={() => setDeleting(null)}>
          <div className="form">
            <p>
              “{deleting.title}
              ”将从列表中移除。网页任务在下次同步时可能重新出现；已完成的任务建议标记完成。
            </p>
            <footer className="dialog-footer">
              <button className="button secondary" onClick={() => setDeleting(null)}>
                取消
              </button>
              <button
                className="button danger"
                onClick={() => {
                  void run(async () => {
                    await window.desktop.deleteTask(deleting.id);
                    setDeleting(null);
                  });
                }}
              >
                删除任务
              </button>
            </footer>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function ClockIcon() {
  return <CalendarRange size={18} />;
}

function Settings({
  preferences,
  run,
  toast,
}: {
  preferences: Preferences;
  run: <T>(operation: () => Promise<T>) => Promise<T | undefined>;
  toast: (value: string) => void;
}) {
  const [draft, setDraft] = useState(preferences);
  useEffect(() => setDraft(preferences), [preferences]);
  return (
    <>
      <section className="page-heading">
        <span className="eyebrow">A SPACE THAT FEELS LIKE YOU</span>
        <h1>按你的习惯，刚刚好。</h1>
        <p>安静地陪伴，也认真地提醒。</p>
      </section>
      <form
        className="settings-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await window.desktop.setPreferences(draft);
            toast('偏好设置已保存');
          });
        }}
      >
        <h2>桌面外观</h2>
        <div className="setting-row">
          <span>
            <strong>窗口背景</strong>
            <small>不透明实色背景，保证文字清晰可读</small>
          </span>
          <span className="connection-badge">实色</span>
        </div>
        {(
          [
            { key: 'alwaysOnTop', label: '始终置顶', hint: '让任务窗口保持在其他应用上方' },
            { key: 'launchAtLogin', label: '开机启动', hint: '安装版启动后安静驻留系统托盘' },
            {
              key: 'notifications',
              label: '截止提醒',
              hint: '提前一天、一小时和到期时发送系统通知',
            },
          ] as const
        ).map(({ key, label, hint }) => (
          <label className="setting-row" key={key}>
            <span>
              <strong>{label}</strong>
              <small>{hint}</small>
            </span>
            <span className="toggle-label">
              <input
                type="checkbox"
                checked={draft[key]}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.checked })}
              />
              <span className="switch" />
            </span>
          </label>
        ))}
        <h2>同步与数据</h2>
        <label className="setting-row">
          <span>
            <strong>自动同步间隔</strong>
            <small>电脑运行且网络连接时生效</small>
          </span>
          <select
            aria-label="自动同步间隔"
            value={draft.syncMinutes}
            onChange={(event) => setDraft({ ...draft, syncMinutes: Number(event.target.value) })}
          >
            {[5, 15, 30, 60, 120].map((value) => (
              <option key={value} value={value}>
                {value} 分钟
              </option>
            ))}
          </select>
        </label>
        <div className="settings-actions">
          <button className="button primary" type="submit">
            <Check size={14} />
            保存设置
          </button>
        </div>
      </form>
      <section className="backup-card">
        <div>
          <h2>给计划留一份备份</h2>
          <p>导出任务与网页配置，不包含账号密码及登录会话。</p>
        </div>
        <div>
          <button
            className="button secondary"
            onClick={() => {
              void run(async () => {
                if (await window.desktop.exportData()) toast('备份已导出');
              });
            }}
          >
            <Download size={14} />
            导出
          </button>
          <button
            className="button secondary"
            onClick={() => {
              void run(async () => {
                if (await window.desktop.importData()) toast('备份已恢复');
              });
            }}
          >
            <Upload size={14} />
            导入
          </button>
        </div>
      </section>
      <p className="settings-footnote">
        <PanelLeftClose size={13} />
        关闭按钮会隐藏到托盘；彻底退出请使用托盘菜单。窗口可拖动、缩放，并记住位置。
      </p>
    </>
  );
}
