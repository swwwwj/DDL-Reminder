# 贡献规范

## 修改流程

从 `main` 建立 `feat/<topic>` 或 `fix/<topic>` 分支。一次提交只表达一个可解释的修改，避免把功能、批量格式化和依赖升级混在一起。已共享的提交不重写；修正采用新的明确提交。

使用 `npm ci` 安装固定版本依赖。提交前运行 `npm run check`；修改桌面交互、网页适配或进程边界时，再运行构建与桌面验收。为业务边界、数据恢复和真实缺陷添加回归测试，不要求为纯样式添加重复性测试。

## 提交标题

遵循 Conventional Commits 1.0.0：

```text
feat(portal): preserve task progress when deadlines change
fix(storage): recover the last valid local snapshot
docs: explain authenticated page setup
```

允许类型：`feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`build`、`ci`、`chore`、`revert`。描述不超过 72 字符，说明行为而不是写“update”或“修改代码”。正文解释必要的设计动机和验证结果，破坏性变更用 `!` 或 `BREAKING CHANGE`。

`npm ci` 通过 `prepare` 配置仓库内 `.githooks`，提交钩子校验标题。完整历史可用以下命令验证：

```powershell
node scripts/check-commits.mjs --range HEAD
```

## 代码评审

检查进程权限、IPC 输入、失败路径、本地数据兼容性、网页会话边界、键盘操作和窄窗口布局。第三方内容按不可信输入处理；禁止将网页 HTML 直接插入界面，禁止动态执行远端提供的脚本。

不得提交密码、Cookie、统一认证票据、个人任务备份、真实课程截图、日志、`node_modules`、构建产物或本机网络配置。公开截图使用独立测试数据。保留依赖和工具的许可及来源说明。
