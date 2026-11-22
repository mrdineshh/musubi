<#
  Builds the zip testers install the Musubi Chrome extension from.

  Usage (PowerShell, from anywhere):   .\deploy\package-extension.ps1
  Output:                              extension-dist\musubi-extension-<version>.zip   (not committed)

  The zip holds the contents of the extension\ folder with manifest.json at its root. A tester extracts it to a folder
  they keep, then chrome://extensions > Developer mode > Load unpacked > pick that folder. The extension ID is fixed by
  the "key" in manifest.json, so it is the same on every computer.
#>
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path $PSScriptRoot -Parent
$ext  = Join-Path $root 'extension'
$manifest = Get-Content (Join-Path $ext 'manifest.json') -Raw | ConvertFrom-Json

foreach ($f in 'manifest.json', 'background.js', 'config.js', 'popup.html', 'icons\icon128.png') {
    if (-not (Test-Path (Join-Path $ext $f))) { throw "Missing $f in the extension folder" }
}

$outDir = Join-Path $root 'extension-dist'
New-Item -ItemType Directory -Force $outDir | Out-Null
$zip = Join-Path $outDir ("musubi-extension-{0}.zip" -f $manifest.version)
if (Test-Path $zip) { Remove-Item $zip }

[System.IO.Compression.ZipFile]::CreateFromDirectory($ext, $zip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
Write-Host ("Created {0} ({1:N0} KB), version {2}" -f $zip, ((Get-Item $zip).Length / 1KB), $manifest.version)
