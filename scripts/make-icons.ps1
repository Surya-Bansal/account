# Generates the PNG app icons from the same design as public/icon.svg.
# Usage (from the repo root):  powershell -ExecutionPolicy Bypass -File scripts\make-icons.ps1
param([string]$Out = (Join-Path $PSScriptRoot '..\public'))

Add-Type -AssemblyName System.Drawing

function New-Icon([int]$Size, [string]$Path) {
    $bmp = New-Object System.Drawing.Bitmap $Size, $Size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $radius = [int]($Size * 0.235)
    $d = $radius * 2
    $shape = New-Object System.Drawing.Drawing2D.GraphicsPath
    $shape.AddArc(0, 0, $d, $d, 180, 90)
    $shape.AddArc($Size - $d, 0, $d, $d, 270, 90)
    $shape.AddArc($Size - $d, $Size - $d, $d, $d, 0, 90)
    $shape.AddArc(0, $Size - $d, $d, $d, 90, 90)
    $shape.CloseFigure()

    $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(79, 70, 229))
    $g.FillPath($brush, $shape)

    $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), ([single]($Size * 0.086))
    $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $left = [single]($Size * 0.28)
    $right = [single]($Size * 0.72)
    foreach ($row in 0.34, 0.5, 0.66) {
        $y = [single]($Size * $row)
        $end = if ($row -eq 0.66) { [single]($Size * 0.55) } else { $right }
        $g.DrawLine($pen, $left, $y, $end, $y)
    }

    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $pen.Dispose(); $brush.Dispose(); $shape.Dispose(); $g.Dispose(); $bmp.Dispose()
    Write-Output "wrote $Path"
}

New-Icon 192 (Join-Path $Out 'icon-192.png')
New-Icon 512 (Join-Path $Out 'icon-512.png')
New-Icon 180 (Join-Path $Out 'apple-touch-icon.png')
