param([string]$Dest = (Join-Path $HOME 'Documents\xhs-live-helper-project'))
$ErrorActionPreference = 'Stop'
$repo = 'https://github.com/ZhaoZhe-Saber/xhs-live-helper-project.git'
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw '未找到 git，请先安装 Git，或直接下载仓库 ZIP。' }
if (Test-Path (Join-Path $Dest '.git')) {
  Write-Host "更新：$Dest" -ForegroundColor Cyan
  git -C $Dest pull --ff-only
} elseif (Test-Path $Dest) {
  if ((Get-ChildItem $Dest -Force | Select-Object -First 1)) { throw "目标目录已存在且不是 git 仓库：$Dest" }
  git clone $repo $Dest
} else {
  Write-Host "下载：$repo" -ForegroundColor Cyan
  git clone $repo $Dest
}
if ($LASTEXITCODE -ne 0) { throw 'git 失败；请把上面的错误发给维护者。' }
Write-Host ''
Write-Host "扩展目录：$(Join-Path $Dest 'extension')" -ForegroundColor Green
Write-Host '下一步：Chrome 打开 chrome://extensions → 开发者模式 → 加载已解压的扩展程序 → 选 extension 文件夹。'
Write-Host '首次语音使用点「准备语音模型」；约 264MB 的模型按需下载并校验。'
