# B 站搜索过滤

在 `search.bilibili.com` 的电脑网页上隐藏不想看的视频和 UP 主。支持等级上限、单独屏蔽 Lv2、短视频促销词、UID 名单和白名单。仅影响本地显示。

## 使用

- 已安装旧版油猴脚本时，将 [新版脚本](dist/BiliSearchFilter.user.js) 的全部内容覆盖到油猴的原脚本编辑器中，保存后刷新 B 站搜索页。脚本名称、命名空间和存储键保持不变。
- 要屏蔽 3 级及以下的账号，打开「搜索过滤 → 规则与名单 → 自动过滤条件」，选「Lv3 及以下」，点「保存并应用」。上限含所选等级，也可自行调整。等级未知时保留结果，白名单优先。
- 作为 Chrome 或 Edge 扩展使用时，可直接加载项目的 `src/` 目录，或解压 [扩展包](dist/BiliSearchFilter-Chrome-Edge.zip) 后加载。两个版本选装其一，设置分别保存。

详见 [安装与使用](docs/安装与使用.md)。使用查询功能时，浏览器只向 B 站请求公开名片数据。设置中可选仅使用页面徽标和本地缓存。

## 开发

`src/filter.js` 是两种安装方式共用的源码。`src/manifest.json` 定义 Chrome 扩展，`scripts/userscript.header` 保存油猴元数据。修改功能后重新生成 `dist/` 下的文件，避免直接修改打包产物。

项目使用 Node.js、npm 和 Python 3。构建仅需 Python 标准库，jsdom 仅供测试使用。可在项目根目录执行以下命令。

```sh
npm ci --ignore-scripts
npm test
npm run build
```

测试位于 `tests/filter.test.cjs`。测试使用模拟页面和模拟网络响应，不会访问真实账号。发布时同步更新 `package.json`、锁文件、扩展清单和油猴头部的版本号。

## 1.1.0

新增可调的账号等级上限，初始上限为 Lv3。旧版的自动过滤模式保持不变，需在面板里选用新模式。等级未知或接口出错时不会按等级误屏蔽。
