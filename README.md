<p align="center">
  <img src="public/mark.svg" width="74" alt="天工标志">
</p>
<h1 align="center">天工 TianGong</h1>
<p align="center"><strong>多 AI 协作开发工作台</strong> · Windows x64 · 4.0.0</p>
<p align="center">把开发、测试和审查分给不同的 AI，改动由你验收。</p>
<p align="center">
  <a href="https://github.com/zy-fu/TianGong/releases/download/v4.0.0/TianGong-4.0.0-Windows-x64.zip"><strong>下载 Windows 便携版</strong></a>　·　
  <a href="https://github.com/zy-fu/TianGong/releases/tag/v4.0.0">发布说明与校验值</a>　·　
  <a href="docs/使用说明.md">使用指南</a>　·　
  <a href="docs/开发与构建.md">源码构建</a>
</p>

TianGong is a local Windows workbench for coordinating AI coding tools. Review changes and test results before applying them. The offline walkthrough needs no AI account. The interface and documentation are primarily in Chinese.

![天工工作台，模拟项目的两个开发任务和独立审查均已交付，等待人工合并](docs/images/workbench.png)

## 第一次打开，试试这件小事

下载 **TianGong-4.0.0-Windows-x64.zip**，完整解压到你能写入的独立文件夹，双击 **天工.exe**。GitHub 的 `Source code` 压缩包只含源码。

1. **看分工**。在“纸舟阅读清单”里点两张成员卡，查看谁写统计功能，谁编写测试。
2. **试功能**。勾选《山谷来信》，剩余阅读时间会从 50 分钟变成 15 分钟。
3. **做决定**。查看七项示例测试的摘要，返回核对，或点“模拟验收通过”。

体验过程不需要登录、Git 或 AI 额度，不会改动你的项目。图中的分工使用模拟回执，演示结果来自随附的[可运行示例](example/README.md)。真实项目可用哪些成员取决于你的安装和授权。

<details>
<summary>查看首次启动与交互界面</summary>

![纸舟入门演示，三张卡片分别说明开发、测试和人工验收](docs/images/welcome.png)

![勾选书目后，剩余阅读时间和进度条同步变化](docs/images/reading.png)

</details>

## 真实项目里怎么协作

比如你想给一个项目增加导出功能。可以让一位成员改导出逻辑，另一位补边界测试，等两份文件交付后交给第三位复核。打开**协作大厅**，就能看到相关任务的依赖、交付文件、审查意见和待办。天工能跟踪经它派发或手动登记的工作，无法读取各软件里其他会话的进度。

![协作大厅的示例分工，两份交付汇合到独立审查，仍需手动核对合并](docs/images/hall.png)

| 你要确认的事 | 去哪里看 |
| --- | --- |
| 谁在改哪些文件，是否互相影响 | 协作大厅按依赖排列任务，开发任务使用独立 Git 副本，同一文件限定一位写入者 |
| 代码到底变了什么 | 任务详情展示草稿、原文与差异。检查结果会区分通过、失败和待核对 |
| 审查意见不一致怎么办 | 决策中心保留意见和证据。同一审查任务的同版代码有新依据时最多补审一次 |
| 这次调用消耗了多少 | 用量与表现记录调用次数，成员提供用量时显示具体数值，未回报的用量不会当作零 |
| 如何保留或撤回代码 | 在代码版本中检查 Git 改动，使用还原点，或打开已安装的 GitHub Desktop |
| 哪些内容会发给外部程序 | 权限与隐私可以限制文件范围、阻止个人资料外发、开启仅本机模式 |

点击 **添加项目**，选择独立项目目录，再到 **AI 成员** 查看这台电脑的可用通道。建议从临时项目和一条不含隐私的短任务开始。完整流程见[第一次协作](docs/使用说明.md)。

## 使用条件

- 便携版内含 Node.js 运行程序。桌面窗口使用 Windows 的 .NET Framework 4.x 和 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。缺少 WebView2 时请安装微软提供的 Evergreen Runtime。
- 版本管理和并行开发需要 Git 或可用的 GitHub Desktop 内置 Git。自动开发还需要可用的 Codex 命令行及对应成员。
- 天工免费开源。AI 软件、订阅、账号、API 密钥和服务额度由使用者自行准备。部分工具只支持手动复制交接。

| 通道 | 工作方式 |
| --- | --- |
| Codex、GitHub Copilot、Grok Build | 检测到支持的本机命令行后可尝试自动交接 |
| Qoder、WorkBuddy Code | 配置对应的命令行组件。支持的模型以实际回执为准 |
| WorkBuddy 桌面版 | 独立验证桌面组件和登录授权，和 WorkBuddy Code 分开处理 |
| DeepSeek Harness、Cursor、ChatGPT、Gemini | 检测到对应入口时可复制交接。Harness 的可选桥接工具需要自行准备 |
| 其他工具 | 支持本机命令行、兼容对话接口和手动交接 |

[成员接入与常见问题](docs/使用说明.md) · [自定义通道](docs/扩展通道.md) · [从对话协作](docs/从对话协作.md)

## 从源码运行

准备 Windows x64、Node.js 24 和 Git，在仓库根目录执行以下命令。核心功能无需安装 npm 依赖。

```powershell
node tools/check.mjs --source
node server.mjs
```

在本机浏览器打开终端输出的完整地址。这是带会话凭据的临时入口，请勿转发或截图公开。按 Ctrl+C 停止。测试和 Windows 构建见[开发与构建](docs/开发与构建.md)。

## 隐私与维护

任务库、交付草稿、运行记录和还原点保存在本机。确认派工后，目标工具可能将任务内容及所选资料发送到其服务。**不要分享运行后的整个天工文件夹**。需要转发时使用发布页的原始 ZIP。详见[隐私与安全](SECURITY.md)。

个人项目，利用业余时间维护，没有固定更新周期。反馈问题前请先移除个人信息及敏感材料。[参与贡献](CONTRIBUTING.md) · [版本记录](CHANGELOG.md)

项目代码采用 [MIT 许可](LICENSE)。随附组件各自的许可和来源见[第三方说明](THIRD_PARTY.md)。感谢 Node.js、QuickJS、WebView2 和 Git 社区。文中第三方名称仅用于说明兼容性。
