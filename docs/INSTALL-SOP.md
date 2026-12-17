# 千帆助手 V1.0.0「启航」安装 SOP（Windows / macOS）

同一份安装包，支持 **Windows 与 macOS 的 Chrome 116+**。  
不需要安装 Node.js、Python，也不需要再下载语音模型；模型和识别引擎已经内置。

- 正式版下载：<https://github.com/ZhaoZhe-Saber/xhs-live-helper-project/releases/tag/v1.0.0>
- 仓库地址：<https://github.com/ZhaoZhe-Saber/xhs-live-helper-project>

> 下图为操作示意，不同 Chrome 版本、系统语言下界面文字可能略有差异。

## 1. 下载并解压

下载：

```text
qianfan-helper-v1.0.0.zip
```

保存到电脑后**先解压**，不要直接在压缩包里操作。

解压后找到 `extension` 文件夹。后续加载的是这个文件夹，不是 ZIP。

---

## 2. 打开 Chrome 扩展页

在 Chrome 地址栏输入：

```text
chrome://extensions
```

按回车。

### Windows

![Windows Chrome 扩展页](images/02-windows-install.png)

### macOS

![macOS Chrome 扩展页](images/01-macos-install.png)

操作顺序：

1. 打开右上角「开发者模式 / Developer mode」；
2. 点击左上角「加载已解压的扩展程序 / Load unpacked」；
3. 如果看不到按钮，先确认开发者模式已打开。

---

## 3. 选择 extension 文件夹

![选择 extension 文件夹](images/03-select-folder.png)

选中解压目录里的 `extension` 文件夹，点击「选择」。

- macOS 示例：`~/Downloads/qianfan-helper-v1.0.0/extension`
- Windows 示例：`下载\qianfan-helper-v1.0.0\extension`

加载成功后，扩展列表里会出现「千帆助手」。  
建议点击浏览器工具栏的拼图图标，把「千帆助手」固定出来，方便之后点击。

---

## 4. 推荐从数据大屏打开助手

先打开小红书千帆的**数据大屏**页面，然后点浏览器右上角的「千帆助手」图标。

![从数据大屏打开助手](images/04-open-from-screen.png)

> Chrome 要求扩展在目标大屏页获得用户授权。  
> **从数据大屏页点扩展图标打开助手**，是最稳定、最简单的流程。

如果侧边栏已经打开，也可以直接点「连接并准备」。

---

## 5. 连接、监听、开启语音控制

按顺序点：

```text
连接并准备
→ 开始监听
→ 语音控制开关
```

![监听与语音控制顺序](images/06-start-listening.png)

然后对着麦克风说：

```text
换到 4 号链接
```

能切换到 4 号商品，说明安装和语音控制正常。

> 建议戴耳机，并确认电脑播放声不会进入直播推流。

---

## 6. macOS 额外权限

macOS 的 Chrome 有时会要求「屏幕与系统音频录制」权限。  
只有系统弹出相关提示时才需要处理：

![macOS 音频权限](images/05-macos-audio-permission.png)

打开：

```text
系统设置 → 隐私与安全性 → 屏幕与系统音频录制
```

找到 **Google Chrome** 并打开，然后完全退出 Chrome 再重新打开。

> Windows 通常不需要这一步。

---

## 常见问题

| 现象 | 处理 |
|---|---|
| 扩展页没有「加载已解压的扩展程序」 | 先打开右上角「开发者模式」 |
| 工具栏找不到千帆助手图标 | 点拼图图标，把「千帆助手」固定到工具栏 |
| 点「开始监听」提示未授权大屏音频 | 先在数据大屏页点一次扩展图标，再重新打开助手；面板不用关闭 |
| 说话没有切换商品 | 确认说了「换到 / 换道」触发词；说「换到 4 号链接」测试 |
| 抽奖没有反应 | 确认定时抽奖已开启、排期时间有效，并且本场已确认 |
| macOS 听不到大屏声音 | 按第 6 步开启 Chrome 的屏幕与系统音频录制权限，重启 Chrome |
| 模型显示准备中/失败 | 模型已内置；先在扩展管理页重新加载扩展，再打开助手 |

---

## 支持范围

- Windows / macOS：同一安装包，不需要分别下载。
- Chrome 116 及以上。
- 使用 Chrome 的 Side Panel，不额外打开新标签页。
- 语音模型与 WASM 运行时随扩展打包；音频不离开浏览器、不上传、不落盘。
- 真实直播操作前请先确认本场；真实抽奖、长时间监听仍建议先小范围测试。
