import { ArrowUpRight, BookOpen, CheckCircle2, Clock3, Globe2, RefreshCw } from 'lucide-react';
import type { Source, SyncProgress } from '../../shared/model';

export function PortalConnection({
  source,
  progress,
  syncing,
  onSync,
  onLogin,
}: {
  source?: Source;
  progress: SyncProgress | null;
  syncing: boolean;
  onSync: () => void;
  onLogin: () => void;
}) {
  return (
    <>
      <section className="page-heading">
        <span className="eyebrow">YOUR COURSES, ONE CLEAR PLAN</span>
        <h1>连接希冀，读取课程待办。</h1>
        <p>后台自动遍历账号中的课程、作业与云实验，只保留尚未截止且尚未提交的事项。</p>
      </section>
      <section className="connect-card">
        <div className="portal-logo">
          <Globe2 size={28} />
        </div>
        <div>
          <h2>武汉大学 · 希冀账号</h2>
          <p>cslabcg.whu.edu.cn</p>
        </div>
        <span className="connection-badge">
          {source?.sessionStatus === 'expired'
            ? '登录已失效'
            : source?.sessionStatus === 'offline'
              ? '网络中断'
              : source?.sessionStatus === 'active'
                ? '已连接'
                : '等待验证'}
        </span>
      </section>
      <div className="source-buttons account-buttons">
        <button className="button primary" disabled={syncing} onClick={onLogin}>
          {source?.lastSyncedAt ? '重新登录希冀账号' : '登录希冀账号'}
          <ArrowUpRight size={14} />
        </button>
        <button className="button secondary" disabled={syncing} onClick={onSync}>
          <RefreshCw size={14} className={syncing ? 'spinning' : ''} />
          {syncing ? '正在同步课程…' : '立即同步所有课程'}
        </button>
      </div>
      <p className="notice">
        在学校网页完成登录即可，无需进入任何课程。登录窗口会自动关闭，应用仍会在后台定时读取。关闭主窗口会驻留托盘；彻底退出后不再同步。登录失效时只需重新登录。
      </p>
      {source?.sessionStatus === 'expired' && (
        <p className="source-error" role="alert">
          学校会话已失效，请重新登录。现有任务与手动完成记录会保留。
        </p>
      )}
      {source?.sessionStatus === 'offline' && (
        <p className="source-error" role="alert">
          暂时无法验证会话，网络恢复后会自动重试。
        </p>
      )}
      {syncing && (
        <section className="account-progress" role="status">
          <strong>{progress ? `正在读取：${progress.course}` : '正在获取课程列表…'}</strong>
          <progress max={progress?.total || 1} value={progress?.completed || 0} />
          <small>
            {progress ? `${progress.completed} / ${progress.total} 门课程` : '正在连接希冀'}
          </small>
        </section>
      )}
      <div className="stats account-stats">
        <div className="stat-card">
          <span className="stat-icon lavender">
            <BookOpen size={18} />
          </span>
          <div>
            <span>上次扫描课程</span>
            <strong>
              {source?.courseCount ?? 0}
              <small> 门</small>
            </strong>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon mint">
            <CheckCircle2 size={18} />
          </span>
          <div>
            <span>未提交待办</span>
            <strong>
              {source?.lastCount ?? 0}
              <small> 项</small>
            </strong>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon peach">
            <Clock3 size={18} />
          </span>
          <div>
            <span>已过滤过期</span>
            <strong>
              {source?.expiredCount ?? 0}
              <small> 项</small>
            </strong>
          </div>
        </div>
      </div>
      {source?.lastSyncedAt && (
        <p className="settings-footnote">
          本次排除已提交 {source.submittedCount ?? 0} 项。网页提交状态不计入手动“已完成”。
        </p>
      )}
      {source?.lastError && (
        <p className="source-error" role="alert">
          {source.lastError}
        </p>
      )}
      <section className="backup-card">
        <div>
          <h2>后台读取，不靠页面标题猜任务</h2>
          <p>
            按课程上下文依次读取完整任务列表及详情，使用作业条目的结束时间。未确定时间的事项不加入自动待办；过期后会自动隐藏。
          </p>
        </div>
      </section>
      <p className="settings-footnote">
        {source?.lastSyncedAt
          ? `上次完成：${new Date(source.lastSyncedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`
          : '登录成功后将自动开始第一次同步。'}{' '}
        · 登录会话仅在本机加密保存。
      </p>
    </>
  );
}
