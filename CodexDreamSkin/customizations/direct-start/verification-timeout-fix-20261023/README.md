# 壁纸启动器超时修复记录

日期：2026-10-23（Asia/Shanghai）

## 问题与修复

原启动记录包含 `Page.enable` 超时，随后注册成功，但整体就绪检查超过 20 秒。原流程因此跳过后台主题维护程序；再次点击已有窗口时也不会补启动维护程序。故障发生时没有保存各项就绪值，无法追溯当时最后卡住的具体条件。

- 移除早期注入中不必要的 `Page.enable`，注册脚本后恢复渲染。
- 临时注册或执行失败以 500 毫秒间隔重试；恢复渲染失败时不执行页面脚本。
- 首次 20 秒等待失败后，核验仍是同一 Codex 进程和浏览器，启动主题维护程序，并进行一次最长 60 秒的非暂停恢复。
- 复用现有窗口也会检查主题并补启动维护程序；已有且身份吻合的维护程序会复用。
- 保留主题、版本、样式、图像就绪、主界面和尺寸检查；超时记录失败条件，不把超时伪装成成功。
- 保留手动暂停；成功后清除过期错误提示文件。

## 已完成的验证

- `test-early-theme.mjs`：通过。覆盖临时失败恢复、严格就绪条件、bootstrap 超时与重试、恢复渲染失败、超时竞态、外站与宠物排除、错误清理。
- `test-theme-startup.mjs`：通过。覆盖一次有界恢复、恢复前启动维护程序、实例改变时停止、持续失败不报成功、已有窗口不暂停。
- 实际运行桌面快捷方式指向的 `CodexWallpaper.exe`：退出码 0，约 3557 毫秒，`phase=ready`、`pass=true`。补启动维护进程 PID 13436。
- 再次运行启动器：退出码 0，约 2925 毫秒，复用同一维护进程。
- 引擎 `--verify`：退出码 0，主页面显示与布局验证 `pass=true`。
- Codex 主进程始终为 PID 10744，未关闭或重启当前聊天。完整退出后的冷启动尚未实测；超时恢复路径通过故障模拟测试。

对应实机记录：`existing-window-repaired.json`、`repeated-launch-reuses-watcher.json`、`visible-theme-verification.json`。

## 文件与备份

修改：`direct-start.mjs`、`early-theme.mjs`、`test-early-theme.mjs`。

新增：`theme-startup.mjs`、`test-theme-startup.mjs`。原 EXE 动态加载这些脚本，无需重新编译或更改快捷方式。

原文件备份：`../backups/timeout-fix-20261023-145059/`。
