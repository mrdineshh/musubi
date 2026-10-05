Add-Type -AssemblyName System.Drawing
$dir = "c:\Users\GCP Intern 4\Downloads\Econz_crm\extension\icons"
if (!(Test-Path $dir)) { 
    New-Item -ItemType Directory -Path $dir -Force 
}

$sizes = @(16, 32, 48, 128)
foreach ($sz in $sizes) {
    $bmp = New-Object System.Drawing.Bitmap $sz, $sz
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    
    # Indigo circle background
    $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(79, 70, 229))
    $g.FillEllipse($brush, 0, 0, ($sz - 1), ($sz - 1))
    
    # White envelope outline
    $penWidth = [Math]::Max(1.0, [float]($sz / 14))
    $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White, $penWidth)
    $margin = [Math]::Floor($sz * 0.22)
    $w = $sz - ($margin * 2)
    $h = [Math]::Floor($w * 0.65)
    $top = [Math]::Floor(($sz - $h) / 2)
    
    $g.DrawRectangle($pen, [float]$margin, [float]$top, [float]$w, [float]$h)
    $midX = [float]($sz / 2)
    $flapY = [float]($top + [Math]::Floor($h * 0.6))
    $g.DrawLine($pen, [float]$margin, [float]$top, $midX, $flapY)
    $g.DrawLine($pen, [float]($margin + $w), [float]$top, $midX, $flapY)
    
    $filePath = Join-Path $dir "icon$sz.png"
    $bmp.Save($filePath, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $bmp.Dispose()
}

Write-Host "Icons generated successfully in $dir"
