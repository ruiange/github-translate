# GitHub 中文翻译助手

基于原 GitHub 中文翻译助手的 Chrome Manifest V3 扩展。只在浏览器本地匹配内置词库，不调用翻译 API。

| 站点 | 支持地址 | 默认状态 |
| --- | --- | --- |
| GitHub | github.com | 沿用原设置，未设置时开启 |
| Vercel | vercel.com | 关闭，需点击授权 |
| MongoDB Atlas | cloud.mongodb.com | 关闭，需点击授权 |
| Neon Console | console.neon.tech | 关闭，需点击授权 |
| Yandex Cloud | yandex.cloud 及其子域 | 关闭，需点击授权 |

刷新已经打开的网页，让新授权站点的内容脚本生效。如果旧版独立扩展仍装着，试用时在 Chrome 扩展管理中暂时关闭对应旧扩展，以免两个扩展同时改同一个页面。这不会变更商店状态。

- `core/`：站点列表和通用的偏好读取与监听。
- `background.js`：仅为获得授权的站点注册内容脚本。
- `sites/`：保留各站词库、匹配和页面保护规则。
- 根目录 `content.js` 和 `dictionary.js`：保留 GitHub 的覆盖逻辑和存储键，商店需沿用原条目。
- `scripts/package-extension.sh`：按白名单生成一个 ZIP。

在 `chrome://extensions` 开启开发者模式，解压本地构建 ZIP 后选择「加载已解压的扩展程序」。本地条目和商店版不是同一扩展 ID；正式迁移必须更新原商店条目，不需重新提交新条目。不推发布标签时不会触发上传。

正式发布前：核对五站翻译、默认权限、实际版本升级与商店说明；四个旧条目在合并版正式可用前继续在线。

## 本地回归

使用 Node.js 测试与 jsdom：

```bash
npm install --no-save --package-lock=false jsdom@26
node --test tests/*.cjs
./scripts/package-extension.sh
```

这些 DOM 回归不取代商店真实升级测试。正式提审前，验证已安装的 1.0.4 可沿用原暂停设置，逐个授予和撤销新站点权限，并验证登录后的实际控制台页面。
