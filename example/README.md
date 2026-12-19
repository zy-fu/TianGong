# 纸舟阅读清单

一个独立的统计函数和七个离线测试。没有网络访问、安装脚本或账号要求。

在便携版解压根目录运行下面的命令。

```powershell
.\runtime\node.exe --test example/reading.test.mjs
```

从源码运行时使用 `node --test example/reading.test.mjs`。

```js
import { readingStats } from './reading.mjs'

const result = readingStats([
  { title: '沿岸灯塔', done: true, minutes: 20 },
  { title: '山谷来信', done: false, minutes: 35 },
  { title: '午后观测手册', done: false, minutes: 15 }
])
// { total: 3, finished: 1, remaining: 2, minutes: 50 }
```

只有 `done === true` 算读完。标题必须是长度大于零的字符串，重复标题分别计数。剩余时间只加总未完成条目的非负安全整数分钟。演示用普通阅读时间，不处理累加结果超过 JavaScript 安全整数范围的极端数据。

想练习一次真实协作时，把本目录的文件复制到应用目录之外的独立目录，添加为自己的项目。试着增加“最长未读时长”字段，安排另一位成员补测试。先确认要改哪些文件，再验收结果。
