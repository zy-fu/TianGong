# Builds a local candidate only. Never signs in, pushes to Git, or publishes a release.
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$version=(Get-Content -LiteralPath package.json -Raw -Encoding UTF8 | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') {throw 'Unexpected version'}
$tag='TianGong-'+$version+'-Windows-x64'
$work=Join-Path $root ('trial\bundle-'+[Guid]::NewGuid().ToString('N'))
$target=Join-Path $work 'TianGong'
$checkFolder=Join-Path $work 'restored'
$out=Join-Path $root ('artifacts\'+$tag)
if (Test-Path -LiteralPath $out) {throw 'Output exists. Keep the previous candidate in a separate directory first.'}
& "$PSScriptRoot\build.ps1" -WithRuntime
$node=Join-Path $root 'runtime\node.exe'
& $node tools/check.mjs
if ($LASTEXITCODE) {throw 'Source checks failed'}
& $node tools/audit.mjs --stage $target
if ($LASTEXITCODE) {throw 'Packaging audit failed'}
$zip=Join-Path $work ($tag+'.zip')
$entries=Get-Content -LiteralPath (Join-Path $work 'verified.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$approved=@{}
function Get-CheckedSource([string]$Relative) {
  $cursor=$target
  foreach ($piece in @('')+$Relative.Split('/')) {
    if ($piece) { $cursor=Join-Path $cursor $piece }
    $info=Get-Item -Force -LiteralPath $cursor
    if ($info.Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Unexpected directory or file link'}
  }
  if (!$info.FullName.StartsWith($target+'\',[StringComparison]::OrdinalIgnoreCase) -or $info.PSIsContainer) {throw 'Unexpected source'}
  return $info.FullName
}
$z=[IO.Compression.ZipFile]::Open($zip,[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach($row in $entries | Sort-Object path){
    $name='TianGong/'+$row.path
    if ($approved.ContainsKey($name) -or $row.path -match '(^|/)\.{1,2}(/|$)|[\\:]|^/|//') {throw 'Unsafe relative path'}
    $approved.Add($name,$row)
    $sourceFile=Get-CheckedSource $row.path
    $entry=$z.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
    $entry.LastWriteTime=[DateTimeOffset]::new(2026,1,1,0,0,0,[TimeSpan]::Zero)
    $inputStream=[IO.File]::OpenRead($sourceFile)
    try {
      $outputStream=$entry.Open()
      try { $inputStream.CopyTo($outputStream) }
      finally { $outputStream.Dispose() }
    } finally { $inputStream.Dispose() }
  }
} finally { $z.Dispose() }
# Compare the archive directory and the uncompressed bytes before extraction.
$z=[IO.Compression.ZipFile]::OpenRead($zip)
$sha=[Security.Cryptography.SHA256]::Create()
try {
  if ($z.Entries.Count -ne $approved.Count) {throw 'Entry count changed'}
  foreach ($entry in $z.Entries) {
    $row=$approved[$entry.FullName]
    if (!$row -or $entry.FullName -cne ('TianGong/'+$row.path) -or $row.bytes -ne $entry.Length) {throw 'Entry mismatch'}
    $stream=$entry.Open()
    try { $digest=[BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','') }
    finally { $stream.Dispose() }
    if ($digest -ne $row.hash) {throw 'Archive content changed'}
    $approved.Remove($entry.FullName)
  }
  if ($approved.Count) {throw 'Missing files'}
} finally { $z.Dispose(); $sha.Dispose() }
[IO.Compression.ZipFile]::ExtractToDirectory($zip,$checkFolder)
$restored=Join-Path $checkFolder 'TianGong'
& $node tools/audit.mjs --verify $restored
if ($LASTEXITCODE) {throw 'Restored bytes differ from audited files'}
$prior=@{}
$scratch=Join-Path $work 'local-test'
try {
  foreach ($name in 'USERPROFILE','HOME','APPDATA','LOCALAPPDATA','TEMP','TMP','TIANGONG_DEMO_ONLY') {
    $prior[$name]=[Environment]::GetEnvironmentVariable($name,'Process')
    $dir=Join-Path $scratch $name
    [void][IO.Directory]::CreateDirectory($dir)
    [Environment]::SetEnvironmentVariable($name,$dir,'Process')
  }
  $env:TIANGONG_DEMO_ONLY='1'
  $app=Start-Process -FilePath (Join-Path $restored '天工.exe') -WorkingDirectory $restored -ArgumentList '--verify-installed' -PassThru -WindowStyle Hidden
  if (!$app.WaitForExit(65000)) {
    if (!$app.HasExited) { $app.Kill(); [void]$app.WaitForExit(5000) }
    throw 'Verification launch timed out'
  }
  if ($app.ExitCode -ne 0) {throw 'Windows desktop launch failed'}
  $homeResult=Get-Content -LiteralPath (Join-Path $restored 'artifacts\desktop-home.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($homeResult.overflow -or $homeResult.title -notmatch '入门示例') {throw 'Fresh demo verification failed'}
  if (Test-Path -LiteralPath (Join-Path $restored 'data\session.local.json')) {throw 'Desktop service did not shut down'}
  Push-Location -LiteralPath $restored
  try {
    & '.\runtime\node.exe' --permission --allow-fs-read=. --test-isolation=none --test example/reading.test.mjs
    if ($LASTEXITCODE) {throw 'Bundled example tests failed'}
  } finally {Pop-Location}
} finally {
  foreach ($name in $prior.Keys) { [Environment]::SetEnvironmentVariable($name,$prior[$name],'Process') }
}
$hash=(Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash.ToLowerInvariant()
$null=New-Item -ItemType Directory -Path $out
Copy-Item -LiteralPath $zip -Destination $out
[IO.File]::WriteAllText((Join-Path $out 'SHA256SUMS.txt'),"$hash  $tag.zip"+[Environment]::NewLine,[Text.Encoding]::ASCII)
Write-Output "Verified: $out"
Write-Output "SHA256: $hash"
