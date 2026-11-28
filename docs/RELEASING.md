# 构建与交付

## 可复现构建

使用 Windows x64、Node.js 24 / npm 11 和仓库锁文件；原生桌面辅助程序通过 Windows 自带 .NET Framework 4.x 的 csc.exe 编译：

```powershell
npm ci
npm run check
npm audit --audit-level=moderate
npm run build
npm run test:desktop
npm run dist
npm run dist:portable
node scripts/desktop-smoke.mjs --packaged
```

不要将密码、Token 或签名证书放入仓库。构建签名通过 electron-builder 的受保护环境变量注入；未配置证书时产物为未签名安装器，Windows 可能提示未知发布者。

所有构建命令显式指定 `--publish never`。CI 只生成并上传运行产物，不创建 GitHub Release，不要求发布 Token。发布应作为单独的维护操作。

## 产物

- `release/DDL-Reminder-<version>-x64-Setup.exe`：每用户安装器，可选择目录与创建快捷方式。
- `release/DDL-Reminder-<version>-x64-Portable.exe`：免安装运行版本。
- `release/win-unpacked/`：已打包应用，可用于安装器生成前的检查。
- `artifacts/`：测试报告、截图和隔离测试数据，不进入源代码包。

安装器与免安装程序不内嵌开发者登录会话和任务。源代码包使用 `git archive` 创建，排除依赖、二进制和本机数据；依赖可通过锁文件重新安装。交付清单注明 Git 提交、Node/npm 版本、检查结果、已知限制和 SHA-256。

## 发布门槛

1. 完整质量检查、桌面样本验收和 Windows 打包通过。
2. 对目标希冀账号完成 `ACCEPTANCE.md` 中的真实页面验收。
3. 核对版本、变更记录、说明文档及依赖许可。
4. 正式公开分发时配置签名并验证安装器；构建与发布不应隐式捆绑。
5. 不改写已经共享的历史，不强推 `main`。发布说明区分已验证行为和待验收能力。
