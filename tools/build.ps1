[CmdletBinding()]
param([switch]$WithRuntime)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$null=New-Item -ItemType Directory -Force -Path trial,artifacts
$env:TEMP=(Resolve-Path trial).Path
$env:TMP=$env:TEMP

function Get-PinnedArchive([string]$Url,[string]$Fingerprint) {
  $file=Join-Path $env:TEMP ([IO.Path]::GetFileName($Url))
  if (!(Test-Path -LiteralPath $file -PathType Leaf)) {
    [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $file -TimeoutSec 240
  }
  if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $Fingerprint) {throw "SHA256 mismatch: $file"}
  return [IO.Compression.ZipFile]::OpenRead($file)
}
function Copy-PinnedEntry($Archive,[string]$Entry,[string]$OutputFile) {
  $src=$Archive.GetEntry($Entry)
  if (!$src) {throw "Missing $Entry"}
  [IO.Compression.ZipFileExtensions]::ExtractToFile($src,(Join-Path $root $OutputFile),$true)
}

$sdk=Get-PinnedArchive 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'
try {
  foreach($name in 'lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll') {
    Copy-PinnedEntry $sdk $name ([IO.Path]::GetFileName($name))
  }
  foreach($name in 'LICENSE.txt','NOTICE.txt') {
    Copy-PinnedEntry $sdk $name "trial/WebView2-$name"
    if ((Get-FileHash -LiteralPath "trial/WebView2-$name").Hash -ne (Get-FileHash -LiteralPath "docs/WebView2-$name").Hash) {throw "SDK notices differ: $name"}
  }
} finally { $sdk.Dispose() }

if ($WithRuntime) {
  $null=New-Item -ItemType Directory -Force -Path runtime
  $node=Get-PinnedArchive 'https://nodejs.org/dist/v24.22.1/node-v24.22.1-win-x64.zip' 'D2046D28C2C3DCD211AC5145C0BF30E2047EF9DFB306693C8C6E2ECCD8B95FA5'
  try {
    Copy-PinnedEntry $node 'node-v24.22.1-win-x64/node.exe' 'runtime/node.exe'
    Copy-PinnedEntry $node 'node-v24.22.1-win-x64/LICENSE' 'runtime/LICENSE.txt'
    if ((Get-FileHash -LiteralPath 'runtime/node.exe').Hash -ne 'D702DAA815EABBFF763C7D3808E235CF031CF2CA70211B56847BC72F51E240E5') {throw 'Node executable mismatch'}
  } finally { $node.Dispose() }
}
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $compiler)) {throw 'Missing .NET Framework 4.x C# compiler'}
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /debug- /codepage:65001 /out:天工.exe /win32icon:天工.ico /win32manifest:tools\app.manifest /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.Drawing.dll /r:Microsoft.Web.WebView2.Core.dll /r:Microsoft.Web.WebView2.WinForms.dll tools\Desktop.cs
if ($LASTEXITCODE) {throw 'Desktop build failed'}
Write-Output 'Built 天工.exe (Windows x64)'
