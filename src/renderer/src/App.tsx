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
  Sparkles,
  ListFilter,
  Pin,
  Download,
  Upload,
  Link2,
  Check,
  Trash2,
  Bell,
  Leaf,
} from 'lucide-react';
import type { Preferences, Source, Task, ViewState } from '../../shared/model';
import { sortTasks } from '../../shared/priority';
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
  const [now, setNow] = useState(Date.now());
  const [syncing, setSyncing] = useState(false);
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
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      offState();
      offSync();
      clearInterval(timer);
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
      setToast(failed.length ? `${failed.length} 个页面需要检查，请查看网页连接。` : '同步完成');
    } catch (error) {
      setToast(friendlyError(error));
    } finally {
      setSyncing(false);
    }
  }
  const tasks = state?.tasks ?? [];
  const active = tasks.filter((task) => !task.completed);
  const day = 86_400_000;
  const todayEnd = Date.parse(
    `${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date(now))}T23:59:59+08:00`,
  );
  const dueToday = active.filter((task) => task.dueAt && Date.parse(task.dueAt) <= todayEnd);
  const week = active.filter((task) => task.dueAt && Date.parse(task.dueAt) <= now + 7 * day);
  const awaiting = active.filter((task) => !task.dueAt);
  let visible =
    page === 'completed'
      ? tasks.filter((task) => task.completed)
      : page === 'today'
        ? dueToday
        : page === 'week'
          ? week
          : active;
  visible = visible.filter((task) =>
    `${task.title} ${task.course}`.toLowerCase().includes(query.toLowerCase()),
  );
  visible =
    sort === 'priority'
      ? sortTasks(visible, now)
      : [...visible].sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'));
  const completed = tasks.length - active.length;
  const sources = state?.sources ?? [];
  const latest = sources
    .map((source) => source.lastSyncedAt)
    .filter((value): value is string => !!value)
    .sort()
    .at(-1);
  const sourceError = sources.some((source) => source.enabled && source.lastError);
  const completion = tasks.length ? Math.round((completed / tasks.length) * 100) : 0;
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

  return (
    <div className="app-shell">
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
          DDL Reminder <span> / </span> 你的时间，自有节奏
        </span>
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
            <Sources sources={sources} syncing={syncing} onSync={sync} run={run} />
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
                    <p>按截止时间、重要程度和预计耗时安排顺序</p>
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
                        {query ? '试试其他关键词。' : '连接希冀自动同步，或添加你的第一项任务。'}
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
                <Sparkles size={13} />
                <span>计划可以调整，你的节奏由你决定。</span>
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
            ? '正在读取网页…'
            : sourceError
              ? '网页连接需要检查'
              : latest
                ? `上次同步 ${new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit' }).format(new Date(latest))}`
                : '希冀尚未同步'}
        </button>
        <span className="status-middle">保存在这台电脑上</span>
        <button
          disabled={syncing || !sources.length}
          onClick={() => {
            void sync();
          }}
        >
          <RefreshCw size={12} className={syncing ? 'spinning' : ''} />
          同步网页
        </button>
      </footer>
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

function Sources({
  sources,
  syncing,
  onSync,
  run,
}: {
  sources: Source[];
  syncing: boolean;
  onSync: () => Promise<void>;
  run: <T>(operation: () => Promise<T>) => Promise<T | undefined>;
}) {
  const [adding, setAdding] = useState<Source | 'new' | null>(null);
  const [removing, setRemoving] = useState<Source | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <section className="page-heading">
        <span className="eyebrow">CONNECTED, AT YOUR PACE</span>
        <h1>让截止日期，自己归位。</h1>
        <p>登录希冀，添加你的作业页面，之后定期自动同步。</p>
      </section>
      <section className="connect-card">
        <div className="portal-logo">
          <Globe2 size={28} />
        </div>
        <div>
          <h2>武汉大学 · 希冀平台</h2>
          <p>cslabcg.whu.edu.cn</p>
        </div>
        <span className="connection-badge">本机会话</span>
      </section>
      <div className="setup-steps">
        <div>
          <span>01</span>
          <strong>在独立窗口登录</strong>
          <p>账号密码直接输入学校网页。</p>
        </div>
        <div>
          <span>02</span>
          <strong>进入自己的作业列表</strong>
          <p>每门课程的列表可分别添加。</p>
        </div>
        <div>
          <span>03</span>
          <strong>收录页面，开始同步</strong>
          <p>只有已添加页面会定期读取。</p>
        </div>
      </div>
      <div className="source-buttons">
        <button
          className="button primary"
          onClick={() => {
            void run(() => window.desktop.openSource());
          }}
        >
          打开希冀登录
          <ArrowUpRight size={14} />
        </button>
        <button
          className="button secondary"
          onClick={() => {
            void run(() => window.desktop.captureSource());
          }}
        >
          <Link2 size={14} />
          收录当前网页
        </button>
        <button
          className="button text"
          onClick={() => {
            setError('');
            setAdding('new');
          }}
        >
          <Plus size={14} />
          填写页面地址
        </button>
      </div>
      <p className="notice">
        完成登录后可关闭网页窗口。登录失效时会提示重登，不会删除已有任务。当前适配读取页面内的任务和明确截止时间；分页、其他课程及单独的详情页需分别添加。首次同步请对照原网页检查完整性。
      </p>
      <header className="section-heading source-section-heading">
        <div>
          <h2>
            已连接的页面 <span className="count-badge">{sources.length}</span>
          </h2>
          <p>默认每 15 分钟同步，可在偏好设置调整</p>
        </div>
        <button
          className="button secondary"
          disabled={syncing || !sources.length}
          onClick={() => {
            void onSync();
          }}
        >
          <RefreshCw size={14} className={syncing ? 'spinning' : ''} />
          {syncing ? '同步中…' : '立即同步'}
        </button>
      </header>
      {!sources.length && (
        <div className="empty-source">
          <Link2 size={24} />
          <p>还没有添加网页。先登录，再收录你的作业列表。</p>
        </div>
      )}
      <div className="sources-list">
        {sources.map((source) => (
          <article className="source-card" key={source.id}>
            <div className="source-card-main">
              <span className="source-card-icon">
                <Globe2 size={18} />
              </span>
              <div>
                <strong>{source.name}</strong>
                <small>
                  {source.course || '未指定课程'} ·{' '}
                  {source.lastSyncedAt ? `已识别 ${source.lastCount} 项` : '等待首次同步'}
                </small>
                <p className="source-url">{source.url}</p>
              </div>
              <label className="toggle-label">
                <input
                  type="checkbox"
                  aria-label={`启用 ${source.name}`}
                  checked={source.enabled}
                  onChange={(event) => {
                    void run(() =>
                      window.desktop.saveSource(
                        {
                          name: source.name,
                          url: source.url,
                          course: source.course,
                          enabled: event.target.checked,
                        },
                        source.id,
                      ),
                    );
                  }}
                />
                <span className="switch" />
              </label>
            </div>
            {source.lastError && (
              <p className="source-error" role="status">
                {source.lastError}
              </p>
            )}
            <div className="source-card-footer">
              <span>
                {source.lastSyncedAt
                  ? `上次成功：${new Date(source.lastSyncedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`
                  : '尚无成功同步记录'}
              </span>
              <div>
                <button
                  onClick={() => {
                    void run(() => window.desktop.openSource(source.id));
                  }}
                >
                  打开网页
                  <ArrowUpRight size={12} />
                </button>
                <button
                  onClick={() => {
                    setError('');
                    setAdding(source);
                  }}
                >
                  编辑
                </button>
                <IconButton label={`移除 ${source.name}`} onClick={() => setRemoving(source)}>
                  <Trash2 size={13} />
                </IconButton>
              </div>
            </div>
          </article>
        ))}
      </div>
      {adding && (
        <Dialog
          title={adding === 'new' ? '添加作业网页' : '编辑网页连接'}
          onClose={() => setAdding(null)}
        >
          <form
            className="form"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError('');
              const data = new FormData(event.currentTarget);
              try {
                await window.desktop.saveSource(
                  {
                    name: String(data.get('name')),
                    url: String(data.get('url')),
                    course: String(data.get('course')),
                    enabled: adding === 'new' ? true : adding.enabled,
                  },
                  adding === 'new' ? undefined : adding.id,
                );
                setAdding(null);
              } catch (reason) {
                setError(friendlyError(reason));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              页面名称
              <input
                autoFocus
                name="name"
                required
                maxLength={100}
                placeholder="例如：软件工程 · 作业列表"
                defaultValue={adding === 'new' ? '' : adding.name}
              />
            </label>
            <label>
              网页地址
              <input
                name="url"
                type="url"
                required
                maxLength={2048}
                placeholder="https://cslabcg.whu.edu.cn/…"
                defaultValue={adding === 'new' ? '' : adding.url}
              />
            </label>
            <label>
              所属课程
              <input
                name="course"
                maxLength={100}
                placeholder="软件工程"
                defaultValue={adding === 'new' ? '' : adding.course}
              />
            </label>
            <p className="notice">
              添加登录后能看到截止时间的页面。不要填写带密码或登录票据的链接。
            </p>
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
            <footer className="dialog-footer">
              <button type="button" className="button secondary" onClick={() => setAdding(null)}>
                取消
              </button>
              <button className="button primary" disabled={busy} type="submit">
                {busy ? '正在保存…' : '保存网页'}
              </button>
            </footer>
          </form>
        </Dialog>
      )}
      {removing && (
        <Dialog title="移除网页连接？" onClose={() => setRemoving(null)}>
          <div className="form">
            <p>停止同步“{removing.name}”。已经导入的任务会保留。</p>
            <footer className="dialog-footer">
              <button className="button secondary" onClick={() => setRemoving(null)}>
                取消
              </button>
              <button
                className="button danger"
                onClick={() => {
                  void run(async () => {
                    await window.desktop.deleteSource(removing.id);
                    setRemoving(null);
                  });
                }}
              >
                移除连接
              </button>
            </footer>
          </div>
        </Dialog>
      )}
    </>
  );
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
        <label className="setting-row">
          <span>
            <strong>窗口不透明度</strong>
            <small>调整整个窗口与桌面融合的程度</small>
          </span>
          <span className="range-control">
            <input
              aria-label="窗口不透明度"
              type="range"
              min="0.65"
              max="1"
              step="0.01"
              value={draft.opacity}
              onChange={(event) => setDraft({ ...draft, opacity: Number(event.target.value) })}
            />
            <output>{Math.round(draft.opacity * 100)}%</output>
          </span>
        </label>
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
