# 暗红冰蓝玻璃主题

2026-10-21 已应用到当前 Dream Skin 窗口；第八版修复新聊天选中态变灰白的问题，选中时保持冰蓝。

主题名称：绫波丽 · 暗红冰蓝玻璃。主题 ID：`rei-crimson-ice-glass`。

- 输入框：24px 毛玻璃、22px 圆角、冰蓝边缘、高光和冰蓝发送按钮。
- 侧栏：完全透明，无模糊、边框或阴影；暗红选中项使用四边均匀的细描边。
- 消息：用户消息使用酒红玻璃，回复使用冰蓝边框；所有边框四边同色同宽，移除单边加粗及单侧高光，输入框聚焦状态亦如此。
- 顶部：菜单栏与会话标题栏完全透明，无底色、渐变、模糊、边框或阴影。
- 页面外侧：取消装饰色边及单侧色条。
- 项目列表：冰蓝文件夹图标、复用原生空白图标槽的聊天文件图标、轻微子级缩进、随状态变化的展开箭头，以及完整暗红圆角轮廓和均匀柔光。原生状态图标及行操作按钮保留。
- 置顶和最近：共用项目聊天的冰蓝文件图标、标题色和完整暗红选中轮廓；无图标槽的行在原生标题 flexbox 内放入装饰图标。最近列表通过原生 Recents 分组标记限定范围。
- 分组标题：置顶、项目、最近统一为 #abd7ed、600 字重。新聊天图标和文字统一 #ace0f7，普通及悬停状态透明无装饰框；选中时使用轻薄冰蓝透明底和四边均匀细描边，保留原生行尺寸和键盘焦点提示。
- 新聊天选中态修复：本地应用源码确认首页状态不再注册父容器的 drop-target 属性，且图标内层增加 text-codex-icon-active；新选择器不再依赖该属性，并直接覆盖图标 SVG 和选中颜色。
- 功能栏：通过 data-app-navigation-rail 限定范围，功能入口和更多按钮使用 #ace0f7 图标；选中或弹出层打开时使用透明暗红底、完整均匀细描边和柔光。栏背景透明、无模糊或外框，个人头像保持原样。
- 原图、居中 cover 裁切和原有 0.87/0.89 暗色遮罩均保留。

## 文件

- 新主题：`../../themes/rei-crimson-ice-glass/`。
- 当前主题：`../../active-theme/`，与保存的新主题 JSON/CSS 完全一致。
- 局部样式：`../../engine/assets/rei-glass-chrome.css`。
- 加载器：`../../engine/scripts/injector.mjs`，仅对新主题 ID 使用上述局部样式。
- 旧主题及原引擎文件：`backup/`。
- 实际窗口截图：初版 `before.png`、`glass-final.png`；第二版 `revision-2/after.png`；当前第三版 `revision-3/after.png`。
- 第三版检查记录：`revision-3/layout-audit.json`、`revision-3/verify.json`。修改前样式保存在 `revision-3/backup/`。
- 当前第四版截图：`revision-4-project-list/after.png`。检查记录：`revision-4-project-list/verify.json`、`revision-4-project-list/project-dom.json`。修改前的第三版样式保存在 `revision-4-project-list/backup/rei-glass-chrome.css`。
- 当前第五版截图：`revision-5-sidebar-top/after.png`。应用和实际计算样式记录：`revision-5-sidebar-top/verify.json`、`revision-5-sidebar-top/top-audit.json`。第四版样式备份：`revision-5-sidebar-top/backup/rei-glass-chrome.css`。
- 当前第六版截图：`revision-6-sidebar-unified/after.png`。验证记录：`revision-6-sidebar-unified/verify.json`、`revision-6-sidebar-unified/sidebar-audit.json`。第五版样式备份：`revision-6-sidebar-unified/backup/rei-glass-chrome.css`。
- 当前第七版截图：`revision-7-navigation-rail/after.png`。验证记录：`revision-7-navigation-rail/verify.json`、`revision-7-navigation-rail/rail-audit.json`。第六版样式备份：`revision-7-navigation-rail/backup/rei-glass-chrome.css`。
- 第八版验证记录：`revision-8-new-chat-selected/verify.json`、`revision-8-new-chat-selected/new-chat-audit.json`。应用时截图：`revision-8-new-chat-selected/after.png`。第七版样式备份：`revision-8-new-chat-selected/backup/rei-glass-chrome.css`。
- 第二版检查记录：`revision-2/layout-audit.json`、`revision-2/verify.json`。
- 第二版修改前的样式备份：`revision-2/backup/`。

引擎升级可能覆盖加载器中的本地主题分支，届时需要重新合并这个分支。原来的 renderer-inject.js 和 dream-skin.css 没有修改。

## 已验证

- 新主题和备份旧主题均通过 payload / Safe CSS 校验。
- 当前窗口载入的第八版主题 revision 为 `82497977e48a6722e3bb`，与预期一致。
- 第八版 payload 和应用检查通过。新选择器在当前窗口仅匹配新聊天。用瞬时隐藏 DOM 克隆模拟源码的普通及选中状态（移除 drop-target，添加 aria-current、原生背景和文字/图标选中类），验证两态图标/文字均为 rgb(172,224,247)；普通态透明无框，选中态冰蓝底及完整描边。克隆在同一同步检查中移除，没有切换用户页面或触发按钮事件。侧栏保持透明、文档无溢出。
- 第七版 payload 校验和应用检查通过；实际 7 个功能图标均为 rgb(172,224,247)，当前选中首页使用暗红底和四边一致的 1.3px 内描边。功能栏背景透明、无模糊和阴影，个人头像未套用规则，新聊天仍无装饰阴影；文档无横纵溢出。已查看实际截图，没有自动切换功能页或打开菜单。
- 第六版 payload 校验和应用检查通过；当前 50 个最近聊天的文件图标均生效，三个分组标题同色且字重均为 600。新聊天四边宽度均为零、box-shadow:none、背景透明；侧栏继续透明，文档无横纵溢出。已查看实际截图；没有自动切换聊天或点击菜单。
- 第五版已确认置顶文件图标的遮罩生效、颜色为 rgb(172,224,247)、pointer-events:none；新聊天入口宽度 112px、底色透明、四边均匀描边。侧栏仍完全透明，页面没有布局溢出。置顶选中态与项目行共用同一声明；没有自动切换用户当前聊天来触发它。
- 第四版新增 CSS 仅位于 PROJECT LIST PREVIEW A 标记区块。实际窗口已确认 6 个项目的冰蓝文件夹与展开方向，7 个项目内聊天的文件图标；置顶和最近列表未生成这些图标，页面无布局溢出。伪元素 pointer-events:none，未改事件处理；没有通过自动点击测试菜单操作。
- 输入框和侧栏在视口内，文档没有横向或纵向布局溢出。
- 实际计算样式确认侧栏底色透明、无模糊、无阴影且四边宽度为零；消息、活动卡片、输入框和选中项四边同宽同色。
- 菜单栏与会话标题栏的计算样式均为 rgba(0,0,0,0)、background-image:none、backdrop-filter:none、box-shadow:none；消息与输入框继续使用毛玻璃。
- 壁纸、备份壁纸、新主题壁纸的 SHA-256 均为 `D700C8F6D8C4DF0700A5FB7C88399843F8695FF1A33E9BDEF954F01877BFFDC7`。
- 初版曾验证现有直接启动入口的 `--check` 能读取该主题。第二版沿用相同加载路径，当前主题与主题库 CSS 一致；没有重启应用，也没有执行重启后的行为测试。
- 引擎无法获取原生 BrowserWindow 信息，使用了 renderer 可见性和布局校验；不将其当作完整原生窗口检查。

## 切回原主题

在 PowerShell 中运行本目录的 `restore-original.ps1`。脚本先验证备份和壁纸，再恢复原主题 JSON/CSS，并在找到已验证的 Codex 会话时即时应用。找不到会话时只保存设置，下一次通过 Dream Skin 启动时生效；不会重启、关闭应用或改动启动项。

恢复脚本经过语法检查，但为保留用户已选择的新效果，没有实际执行恢复。
