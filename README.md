# 绫波丽 · 暗红冰蓝玻璃

这是 Windows 版 Codex Dream Skin 1.5.21 的个人主题备份。当前样式使用固定的整窗壁纸，侧栏和顶栏透明，消息和输入框使用暗红与冰蓝描边。

## 取回壁纸

- [人物原图](CodexDreamSkin/themes/rei-crimson-ice/background.jpg)
- [整窗壁纸](CodexDreamSkin/themes/rei-crimson-ice-glass/background.png)
- [第一版延展背景](CodexDreamSkin/customizations/rei-native/ambient.png)
- [CodexNew 图标](launcher-icons/CodexNew.ico)

在 Prism 中使用时，直接从壁纸面板导入整窗 PNG 即可。下列运行文件专用于旧版 Dream Skin。

## 取回旧主题

1. 需要完整旧环境时，先备份当前设置并正常退出 Codex 和 Prism。上游程序见 [Codex Dream Skin 1.5.21](https://github.com/Fei-Away/Codex-Dream-Skin/releases/tag/v1.5.21)。仓库中的 `upstream` 目录保存了该版本的 Windows 安装包、校验值、许可和原始引擎文件。安装包提供运行所需的 Node 和主题管理器。
2. 安装对应版本并关闭旧引擎后，将仓库中 `CodexDreamSkin` 目录的内容合并到 `%LOCALAPPDATA%\CodexDreamSkin`，保留安装器提供的运行时。当前版本依赖 `active-theme` 下的壁纸、主题配置，以及 `engine` 下定制的渲染器、样式和启动脚本。仅导入早期主题包不会还原全部玻璃效果。
3. 旧版专用启动器位于 `customizations/direct-start/CodexWallpaper.exe`，源代码和构建相关脚本在同一目录。启动时会尝试重新识别本机 Codex。2026 年 10 月的适配逻辑可能需要按新版客户端调整，未在当前客户端启动旧版进行验证。

## 版本记录

- `customizations/versions/rei-native-v1` 保留原始人物图和延展层。第二版 `rei-native-v2` 使用整窗背景。恢复这两版时请使用干净的 1.5.21 引擎，后来的玻璃版更改了引擎文件，旧版恢复程序会检查文件哈希。
- `customizations/crimson-ice-glass-20261021` 保留玻璃效果的样式修改记录和历史备份。另见 `version-backups` 和 `workspace` 中的早期制作脚本与主题包。早期脚本仅供查阅，部分路径与当时的电脑环境有关。
- 为保护隐私，省略了带对话内容的截图、含截图的旧压缩包、浏览器资料、Codex 全局配置、启动日志和本机快捷方式。两版快照清单只移除了预览截图条目，其余文件保留原校验值。早期制作脚本中的生成图片路径改为指向存档内的图片。
- 文件完整性可参照根目录的 `SHA256SUMS.txt`。图片和角色素材仅作个人存档，上游软件许可见 [LICENSE](upstream/LICENSE.txt) 及 [NOTICE](upstream/NOTICE.md)。
