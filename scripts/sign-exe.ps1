# sign-exe.ps1 - Authenticode-sign a built exe when a certificate is configured.
#
#   $env:CC_SIGN_PFX  = 'C:\path\to\codesign.pfx'
#   $env:CC_SIGN_PASS = 'pfx password'        (optional)
#
# No certificate configured = unsigned build, nothing to do. SmartScreen only
# trusts signed binaries with reputation, so a release build should set both
# variables before running build-release.ps1 / build-portable.ps1.
param([Parameter(Mandatory = $true)][string]$Path)
$ErrorActionPreference = 'Stop'

if (-not $env:CC_SIGN_PFX) { Write-Host "SIGN skipped (no CC_SIGN_PFX)"; exit 0 }
if (-not (Test-Path $env:CC_SIGN_PFX)) { throw "signing cert not found: $($env:CC_SIGN_PFX)" }
if (-not (Test-Path $Path)) { throw "file to sign not found: $Path" }

$signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter 'signtool.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match '\\x64\\signtool\.exe$' } |
    Sort-Object FullName -Descending |
    Select-Object -First 1 -ExpandProperty FullName
if (-not $signtool) { throw "signtool.exe not found - install the Windows SDK signing tools" }

$signArgs = @(
    'sign', '/fd', 'SHA256',
    '/tr', 'http://timestamp.digicert.com', '/td', 'SHA256',
    '/f', $env:CC_SIGN_PFX
)
if ($env:CC_SIGN_PASS) { $signArgs += @('/p', $env:CC_SIGN_PASS) }
$signArgs += $Path

& $signtool @signArgs
if ($LASTEXITCODE -ne 0) { throw "signtool failed with code $LASTEXITCODE" }

& $signtool verify /pa $Path
if ($LASTEXITCODE -ne 0) { throw "signature verification failed" }
Write-Host "SIGN OK -> $Path"
