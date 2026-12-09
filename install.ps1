$ErrorActionPreference = 'Stop'
if ($args.Count -ne 0) { throw 'Usage: install.ps1 (no arguments)' }
function Test-Node($Path) {
    if (!$Path -or !(Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    & $Path -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=19?0:1)' 2>$null
    return $LASTEXITCODE -eq 0
}
$root = Join-Path $env:LOCALAPPDATA 'PiArro000'
$previous = Join-Path $env:ProgramFiles 'PiArro000'
$installer = Join-Path $PSScriptRoot 'installer.mjs'
$node = (Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue).Source
if (!(Test-Node $node)) { $node = Join-Path $root 'node\node.exe' }
if (!(Test-Node $node)) { $node = Join-Path $previous 'node\node.exe' }
if (Test-Node $node) { & $node $installer; exit $LASTEXITCODE }
if ([Console]::IsInputRedirected -or (Read-Host 'Install a per-user Node.js runtime via fnm? [y/N]') -notmatch '^(y|yes)$') {
    throw 'Node.js >=22.19.0 is required.'
}
$stage = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    $fnm = (Get-Command fnm.exe -CommandType Application -ErrorAction SilentlyContinue).Source
    if (!$fnm -and (Test-Path (Join-Path $root 'fnm\fnm.exe'))) { $fnm = Join-Path $root 'fnm\fnm.exe' }
    if (!$fnm) {
        $zip = Join-Path $stage 'fnm.zip'
        Invoke-WebRequest -UseBasicParsing 'https://github.com/Schniz/fnm/releases/latest/download/fnm-windows.zip' -OutFile $zip
        Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $stage 'archive')
        $dir = New-Item -ItemType Directory -Path (Join-Path $stage 'fnm')
        $fnm = Join-Path $dir.FullName 'fnm.exe'
        $binary = Get-ChildItem (Join-Path $stage 'archive') -Filter fnm.exe -File -Recurse | Select-Object -First 1
        if (!$binary) { throw 'fnm.exe not found' }
        Copy-Item -LiteralPath $binary.FullName -Destination $fnm
        $env:PI_FLAVOUR_FNM_SOURCE = 'fnm'
    }
    $env:FNM_DIR = Join-Path $stage 'runtime'
    & $fnm install --lts
    if ($LASTEXITCODE -ne 0) { throw 'fnm install failed' }
    $node = & $fnm exec --using=lts-latest node -p 'process.execPath'
    if (!(Test-Node $node)) { throw 'fnm did not provide compatible Node.js' }
    $env:PI_FLAVOUR_NODE_SOURCE = Split-Path -Parent $node
    & $node $installer $stage
    exit $LASTEXITCODE
} finally {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
