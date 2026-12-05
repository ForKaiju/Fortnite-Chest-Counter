# build-portable.ps1 — one-file portable Chest Counter.
#
#   .\build-portable.ps1
#
# Produces release\Chest-Counter-<version>-win-x64-portable.exe:
#   the compiled stub (portable-sfx.cs) with the release zip appended, plus an
#   8-byte little-endian footer holding the payload offset. Double-click it and
#   it unpacks once into %LOCALAPPDATA%\Chest Counter Portable, then launches.
#
# Run build-release.ps1 first: this only wraps an existing release zip.
param(
    [string]$Zip = ''
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot

$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$release = Join-Path $root 'release'
if (-not $Zip) { $Zip = Join-Path $release "Chest-Counter-$version-win-x64.zip" }
if (-not (Test-Path $Zip)) { throw "release zip not found: $Zip (run build-release.ps1 first)" }

$source = Join-Path $root 'scripts\portable-sfx.cs'
if (-not (Test-Path $source)) { throw "stub source missing: $source" }

# Windows PowerShell 5.1 ships the .NET Framework compiler; no SDK needed.
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
    $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
}
if (-not (Test-Path $csc)) { throw 'csc.exe not found (needs .NET Framework 4.x)' }

$work    = Join-Path $env:TEMP ('cc-portable-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work -Force | Out-Null
$stub    = Join-Path $work 'stub.exe'
$outExe  = Join-Path $release "Chest-Counter-$version-win-x64-portable.exe"

try {
    $icon = Join-Path $root 'build\icon.ico'
    $manifest = Join-Path $root 'scripts\app.manifest'

    # Real version resources and a manifest. An unsigned exe with no company,
    # no product name and no requestedExecutionLevel is the exact shape
    # SmartScreen and Defender heuristics score as a dropper.
    $asmInfo = Join-Path $work 'AssemblyInfo.cs'
    $parts = $version.Split('.')
    while ($parts.Count -lt 4) { $parts += '0' }
    $asmVer = ($parts[0..3] -join '.')
    @"
using System.Reflection;
[assembly: AssemblyTitle("Chest Counter")]
[assembly: AssemblyDescription("Chest Counter portable - one file, unpacks to %LOCALAPPDATA% and runs")]
[assembly: AssemblyProduct("Chest Counter")]
[assembly: AssemblyCompany("ForKaiju")]
[assembly: AssemblyCopyright("Copyright (c) 2026 ForKaiju")]
[assembly: AssemblyTrademark("")]
[assembly: AssemblyConfiguration("Release")]
[assembly: AssemblyVersion("$asmVer")]
[assembly: AssemblyFileVersion("$asmVer")]
[assembly: AssemblyInformationalVersion("$version")]
[assembly: System.Runtime.InteropServices.ComVisible(false)]
"@ | Set-Content -Path $asmInfo -Encoding UTF8

    $cscArgs = @(
        '/nologo', '/target:winexe', '/optimize+', '/platform:anycpu',
        ('/out:"' + $stub + '"'),
        '/reference:System.dll',
        '/reference:System.Drawing.dll',
        '/reference:System.Windows.Forms.dll',
        '/reference:System.IO.Compression.dll',
        '/reference:System.IO.Compression.FileSystem.dll'
    )
    if (Test-Path $icon) { $cscArgs += ('/win32icon:"' + $icon + '"') }
    if (Test-Path $manifest) { $cscArgs += ('/win32manifest:"' + $manifest + '"') }
    $cscArgs += ('"' + $asmInfo + '"')
    $cscArgs += ('"' + $source + '"')

    & $csc @cscArgs
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $stub)) { throw "csc failed with exit code $LASTEXITCODE" }

    # assemble: [stub][zip][int64 zip offset]
    if (Test-Path $outExe) { Remove-Item $outExe -Force }
    $out = [System.IO.File]::Open($outExe, [System.IO.FileMode]::CreateNew)
    try {
        $stubBytes = [System.IO.File]::ReadAllBytes($stub)
        $out.Write($stubBytes, 0, $stubBytes.Length)

        $zipBytes = [System.IO.File]::ReadAllBytes($Zip)
        $offset = [int64]$stubBytes.Length
        $out.Write($zipBytes, 0, $zipBytes.Length)

        $footer = [BitConverter]::GetBytes($offset)
        $out.Write($footer, 0, $footer.Length)
    } finally {
        $out.Dispose()
    }

    $mb = [math]::Round((Get-Item $outExe).Length / 1MB, 1)

    # sign the finished file, not the stub: the signature covers the payload
    & (Join-Path $root 'scripts\sign-exe.ps1') -Path $outExe

    $hash = (Get-FileHash $outExe -Algorithm SHA256).Hash.ToLower()
    Write-Host "PORTABLE OK -> $outExe ($mb MB)"
    Write-Host "sha256 $hash"
} finally {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
