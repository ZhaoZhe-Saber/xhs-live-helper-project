# 给其他用户的 DSH 一键更新口令

发送时可附上这句：

> 主播只管讲：千帆助手 V1.2.0 会自动换品、跟着讲解弹卡、到点抽奖，还把每个商品的点击、支付和爆款机会实时算出来，一个人就能稳稳跑完直播中控。

把下面整段直接发给对方的 DSH 即可，不需要再看仓库、源码或安装依赖。

```text
请帮我把「千帆助手」更新到 V1.2.0（同一个版本，不要升版本号）。不用读源码、不用解释，直接做事。

1. 已装旧版：在 Chrome 扩展页查到「千帆助手」的目录；把下面 zip 解压，解压目录里的 extension 里除 models 外的文件，逐个覆盖到旧 extension 目录。旧 extension\models 里的 *.onnx 与 tokens 必须原样保留，千万别删。若已有正在进行的直播，先等我空下来再重载扩展。
   没装过：解压到默认的 Documents\qianfan-helper-v1.2.0，Chrome 扩展页开开发者模式，加载其中的 extension 文件夹。
2. 下载（约4.7MB，不要下源码包）：
   https://github.com/ZhaoZhe-Saber/xhs-live-helper-project/releases/download/v1.2.0/qianfan-helper-v1.2.0.zip
3. 更新完告诉我在 chrome://extensions 点该扩展的「重新加载」，并确认侧栏底部是 V1.2.0。第一次用语音再点「准备语音模型」，等模型下载完；原来已有模型就不用重下。

如果找不到旧扩展目录，先问我路径。不要改版本号、不要删 models、不要动我的直播数据。
```
