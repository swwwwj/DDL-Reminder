# 工程规范及来源

本项目在实现前查阅以下公开规范，并采用与桌面应用相适配的部分。并不声称符合某组织内部全部工程要求。

| 参考                                                                                | 项目落实方式                                                                                  |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html)   | 明确的领域类型、描述性命名、模块职责划分、优先 `const`、避免 `any`；边界使用 `unknown` 后校验 |
| [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)        | 类型与可选作用域、明确描述、仓库提交钩子及历史检查脚本                                        |
| [Electron Security](https://www.electronjs.org/docs/latest/tutorial/security)       | 沙箱、上下文隔离、远程页面无 Node 权限、窄 IPC 接口、发送者校验及导航白名单                   |
| [Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window) | 实色窗口、模式切换与窗口状态按官方接口实现                                                    |

| [Microsoft SetParent](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setparent) | 桌面父窗口、WS_CHILD / WS_POPUP 样式切换及跨进程 DPI 限制 |

查阅日期：2026-11-27；桌面模式窗口接口补充查阅于 2026-11-28。工具链版本以 `package-lock.json` 为准。

## 自动约束

- TypeScript 严格模式、未使用符号检查、数组索引空值检查。
- ESLint 检查代码问题、React Hooks 和显式 `any`。
- Prettier：UTF-8、LF、两空格、单引号、统一格式。
- 精确依赖版本和锁文件；使用 `npm ci`，避免在日常构建中隐式升级。
- Windows CI 检查、构建、真实 Electron 样本验收及安装器生成。

## 设计规则

1. 渲染进程只负责交互与展示，不访问磁盘、系统进程或登录凭据。
2. 领域解析和排序可独立测试；网页 DOM 采集与日期规则分离。
3. 所有 IPC 入参在主进程校验，来源必须为桌面主窗口的主框架。
4. 不把失败结果解释为数据删除；保存采用串行原子替换，并保留上一版。
5. 确切截止时间必须有证据；不对含糊日期补造时刻。
6. 错误信息给用户提供恢复路径。后台日志只记录失败类别，不记录网页、账号和 URL。
7. 样式变化验证完整窗口和 420px 窄窗口；交互支持可访问名称、可见焦点、原生模态对话框和减少动画偏好。

## 依赖修复说明

构建工具间接使用的 `minimatch` 存在已知拒绝服务问题。使用根 `overrides` 固定到 `11.0.1`；更新或移除此覆盖时，须重新运行审计、完整 Windows 构建与安装器打包，避免仅以审计通过判断兼容性。
