<#
  Builds what people install the Musubi Chrome extension from.

  Usage (PowerShell, from anywhere):   .\deploy\package-extension.ps1          the folder (what is handed out)
                                       .\deploy\package-extension.ps1 -Zip     also a zip, only for a Chrome Web Store upload
  Output:                              extension-dist\musubi-extension\          (not committed)

  The folder holds the contents of extension\ with manifest.json at its root. A tester copies it to a place they keep,
  then chrome://extensions > Developer mode > Load unpacked > pick that folder. For an update, replace the folder's
  contents and press reload on the card. The extension ID is fixed by the "key" in manifest.json.
#>
param([switch]$Zip)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path $PSScriptRoot -Parent
$ext  = Join-Path $root 'extension'
$manifest = Get-Content (Join-Path $ext 'manifest.json') -Raw | ConvertFrom-Json

foreach ($f in 'manifest.json', 'background.js', 'config.js', 'popup.html', 'icons\icon128.png') {
    if (-not (Test-Path (Join-Path $ext $f))) { throw "Missing $f in the extension folder" }
}

$outDir = Join-Path $root 'extension-dist'
$folder = Join-Path $outDir 'musubi-extension'
if (Test-Path $folder) { Remove-Item $folder -Recurse -Force }
New-Item -ItemType Directory -Force $folder | Out-Null
Copy-Item (Join-Path $ext '*') $folder -Recurse
Write-Host ("Created {0}, version {1}" -f $folder, $manifest.version)

if ($Zip) {
    $file = Join-Path $outDir ("musubi-extension-{0}.zip" -f $manifest.version)
    if (Test-Path $file) { Remove-Item $file }
    [System.IO.Compression.ZipFile]::CreateFromDirectory($ext, $file, [System.IO.Compression.CompressionLevel]::Optimal, $false)
    Write-Host ("Created {0} for the Chrome Web Store" -f $file)
}
