# 第三方组件与版权说明

[MIT 许可](LICENSE)覆盖本项目原创部分。下列组件保留各自的许可与声明。产品和服务名称属于各自权利人，列出名称仅为说明兼容性。

| 组件 | 分发内容 | 许可与来源 |
| --- | --- | --- |
| Node.js 24.22.1 Windows x64 | 仅便携版附带 `runtime/node.exe` | [官方发行目录](https://nodejs.org/dist/v24.22.1/) 中 Windows x64 ZIP 的完整 LICENSE，随包保存为 `runtime/LICENSE.txt` |
| Microsoft.Web.WebView2 1.0.2903.40 | 构建时提取托管接口库和 x64 Loader | [NuGet 来源](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40) · [LICENSE](docs/WebView2-LICENSE.txt) · [NOTICE](docs/WebView2-NOTICE.txt) |
| quickjs-emscripten-core 0.32.0 | `lib/vendor/quickjs/core.cjs` | [许可](lib/vendor/quickjs/LICENSE-core.txt) |
| @jitl/quickjs-ffi-types 0.32.0 | `lib/vendor/quickjs/ffi.cjs` | [许可](lib/vendor/quickjs/LICENSE-ffi.txt) |
| @jitl/quickjs-singlefile-cjs-release-sync 0.32.0 | `lib/vendor/quickjs/variant.cjs`，包含 QuickJS 相关代码 | [许可与作者声明](lib/vendor/quickjs/LICENSE-variant.txt) |

QuickJS 组件的 npm 来源和完整性指纹见 [source-lock.json](lib/vendor/quickjs/source-lock.json)。取各包的 `dist/index.js`，使用本地 CommonJS 文件名，将对 `@jitl/quickjs-ffi-types` 的引用改为 `./ffi.cjs`。各包的 LICENSE 原样保留。

WebView2 浏览器运行环境、Git、GitHub Desktop、Python、Poppler、Playwright、各 AI 客户端和模型服务均未打入便携包。用户需按各自许可安装和使用。项目截图由本地界面与模拟数据生成。发行文件不带第三方软件图标、原开发机配置或账号。
