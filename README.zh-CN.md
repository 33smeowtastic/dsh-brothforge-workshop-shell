# 骨汤工坊 · 设置壳

[English](README.md)

`@brothforge/workshop-shell` · v1.1.0，适用于 DeepSeek Harness（DSH）0.3.0-rc.2。

在 DSH 左侧「骨汤工坊」管理共享外观和已安装插件。「常规设置」按开场动画、机械转盘、字符背景、桌宠的顺序显示已安装项。Meow-O 启用并注册设置后，「桌宠」会出现在第二个页签。

在 DSH 中安装任一视觉插件 v1.0.1 就能启用随包附带的设置壳，也可直接安装设置壳。已装 v1.0.0 设置壳时，视觉插件沿用原版，请在 DSH 中单独升级设置壳。可选桌宠 `@local/meow-o-pet` v1.0.0 可独立安装、运行和卸载。设置壳不包含桌宠模型，模型另有非商用授权限制。

## 构建与安装

```sh
npm ci
npm run build
npm test
npm pack
```

安装包包含 Cordis 补丁、服务端入口、Web 客户端、图标及文档。在隔离 Profile 中从 DSH 原生插件管理器加载本地安装包。React 和宿主接口由 DSH 提供。

## 插件源配置

可配置的插件 ID 为 `intro`、`dial`、`particles`、`pet`。每个视觉插件安装包上限为 32 MiB，桌宠为 64 MiB。功能插件从 DSH 原生插件管理器安装。需要配置壳的本地更新源时，可在隔离 Profile 中使用以下 Cordis 插件配置。

```yaml
sources:
  intro:
    archivePath: /absolute/path/to/brothforge-dsh-intro-1.0.1.tgz
    version: 1.0.1
  particles:
    manifestUrl: https://releases.example/particles/latest.json
```

只配置由你信任和控制的发行源，不要填未经审核的 manifest 地址，也不要向非受信用户开放源配置。

Release manifest 包含 `name`（与目录包名一致）、`version`（SemVer）、`archiveUrl`（HTTPS 或相对地址）、`sha256`（安装包的 64 位十六进制 SHA-256）。本地包也可在源中填入 `sha256`。未配置时不访问任何默认网址。远端校验以配置的 manifest 为信任根，由 DSH 再核验预期包名和版本。内容寻址缓存用于避免源文件移动导致已安装的文件依赖失效。

Cordis 服务 `brothforgeShell` 仅允许 Profile 所有者执行 `suiteStatus()`、`setModuleEnabled({id,enabled})` 和 `upgradeModule({id,targetVersion?})`。升级只接受所有者配置的来源，并保留原启停状态。DSH 返回需要重启时，面板会明确提示。

前端入口为 `window.__BROTHFORGE_WORKSHOP_SHELL__`，类型声明随包的 `./protocol` 提供。总线出现或移除时发出 `brothforge-workshop-shell:change`。通过 `registerSettings(id,{title,mount})` 和 `registerCard(id,{title,description,action})` 注册设置块和卡片；调用返回的卸载函数可解除注册。设置块的挂载函数可返回卸载函数。转盘发布的是视口 CSS 像素。设置面板只显示已安装插件的开关。

先构建三个同级插件仓库，再在本仓运行 `npm run build`，双击打开 `integration/preview.html`。构建将普通脚本生成到 `dist/`。离线预览在内存宿主运行真实构建产物，不需要网络或服务器。关闭开关后模块停用，如需移除安装包，再点击卸载按钮。

Pocket 图片跟随通过当前 DSH Profile 的认证连接读取电脑上的图片。开场动画和机械转盘共用「跟随桌面图片」开关，关闭后可以为当前 Pocket 浏览器分别保留覆盖图。离线预览在地址后加 `?pocket` 可以试用开关，所有改动只在预览中生效。

先打包设置壳，再为三个功能仓库准备同一份壳归档并分别打包。以下命令在设置壳仓库运行。

```sh
npm pack --pack-destination dist
node integration/stage-companion.mjs dist/brothforge-workshop-shell-1.1.0.tgz ../dsh-brothforge-intro ../dsh-brothforge-particles ../dsh-brothforge-dial
```

在每个功能仓库运行 `npm pack --pack-destination dist`。回到本仓重跑 `npm run build` 可刷新离线预览，也可用 `npm run preview` 启动 HTTP 预览。`npm run test:e2e` 和 `npm run test:chrome` 的 HTTP 联测使用真实归档和模拟 DSH，v1.0.2 为合成升级样例。

## 许可

源码采用 MIT。名称、标识与品牌媒体素材另有权利边界，请见 [LICENSE](LICENSE)。随包提供去掉容器元数据和封面的工坊背景音乐。[Manrope 字体](licenses/Manrope-OFL.txt) 按 SIL Open Font License 提供。

内置图片、盘面、标识及音频不属于 MIT 授权范围。适用条款及字体例外见[内置素材说明](NOTICE.md)。
