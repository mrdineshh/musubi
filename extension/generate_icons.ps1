Add-Type -AssemblyName System.Drawing
# Econz CRM extension icons - navy brand theme (#001f3e -> #0b3a6b -> #238cc8), white envelope, mint accent.
$dir = Join-Path $PSScriptRoot "icons"
if (!(Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }

function New-RoundedRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $p.AddArc($x, $y, $d, $d, 180, 90)
    $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure()
    return $p
}

# Draw once at 512px, then downscale for each size (keeps the 16px icon smooth).
$S = 512
$big = New-Object System.Drawing.Bitmap $S, $S
$g = [System.Drawing.Graphics]::FromImage($big)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

# Rounded-square navy-to-blue gradient tile
$tile = New-RoundedRect 8 8 ($S - 16) ($S - 16) 112
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush (
    (New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point $S, $S),
    [System.Drawing.Color]::FromArgb(0, 31, 62), [System.Drawing.Color]::FromArgb(35, 140, 200))
$g.FillPath($grad, $tile)

# Soft highlight on the top edge
$hi = New-Object System.Drawing.Drawing2D.LinearGradientBrush (
    (New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point 0, 220),
    [System.Drawing.Color]::FromArgb(60, 255, 255, 255), [System.Drawing.Color]::FromArgb(0, 255, 255, 255))
$g.SetClip($tile)
$g.FillRectangle($hi, 0, 0, $S, 220)
$g.ResetClip()

# White envelope body
$ex = 96; $ey = 150; $ew = 320; $eh = 220
$env = New-RoundedRect $ex $ey $ew $eh 28
$g.FillPath([System.Drawing.Brushes]::White, $env)

# Envelope flap (navy V) drawn as a thick rounded line
$flap = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(11, 58, 107)), 26
$flap.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$flap.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$flap.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
$pts = @(
    (New-Object System.Drawing.PointF ($ex + 40), ($ey + 52)),
    (New-Object System.Drawing.PointF ($ex + $ew / 2), ($ey + 128)),
    (New-Object System.Drawing.PointF ($ex + $ew - 40), ($ey + 52))
)
$g.DrawLines($flap, $pts)

# Teal "synced" dot with white ring at the bottom-right corner
$cx = 388; $cy = 372; $cr = 62
$g.FillEllipse([System.Drawing.Brushes]::White, ($cx - $cr - 10), ($cy - $cr - 10), (($cr + 10) * 2), (($cr + 10) * 2))
$mint = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(29, 164, 151))
$g.FillEllipse($mint, ($cx - $cr), ($cy - $cr), ($cr * 2), ($cr * 2))
$tick = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), 18
$tick.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$tick.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$tick.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
$g.DrawLines($tick, @(
    (New-Object System.Drawing.PointF ($cx - 28), $cy),
    (New-Object System.Drawing.PointF ($cx - 8), ($cy + 22)),
    (New-Object System.Drawing.PointF ($cx + 30), ($cy - 20))
))
$g.Dispose()

foreach ($sz in @(16, 32, 48, 128)) {
    $bmp = New-Object System.Drawing.Bitmap $sz, $sz
    $gr = [System.Drawing.Graphics]::FromImage($bmp)
    $gr.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $gr.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $gr.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $gr.Clear([System.Drawing.Color]::Transparent)
    $gr.DrawImage($big, 0, 0, $sz, $sz)
    $bmp.Save((Join-Path $dir "icon$sz.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $gr.Dispose()
    $bmp.Dispose()
}
$big.Dispose()
Write-Host "Icons generated successfully in $dir"
