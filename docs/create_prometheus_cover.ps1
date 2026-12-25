Add-Type -AssemblyName System.Drawing

$outputDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$width = 1600
$height = 2400
$bitmap = [System.Drawing.Bitmap]::new($width, $height)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

function New-SolidBrush([string]$Hex) {
    $color = [System.Drawing.ColorTranslator]::FromHtml($Hex)
    return [System.Drawing.SolidBrush]::new($color)
}

function Add-Text([string]$Text, [float]$X, [float]$Y, [float]$MaxWidth,
    [float]$FontSize, [string]$FontName, [System.Drawing.FontStyle]$Style,
    [System.Drawing.Brush]$Brush, [System.Drawing.StringAlignment]$Alignment,
    [float]$LineHeight = 0) {
    $font = [System.Drawing.Font]::new($FontName, $FontSize, $Style)
    $format = [System.Drawing.StringFormat]::new()
    $format.Alignment = $Alignment
    $format.LineAlignment = [System.Drawing.StringAlignment]::Near
    $rect = [System.Drawing.RectangleF]::new($X, $Y, $MaxWidth, 350)
    $graphics.DrawString($Text, $font, $Brush, $rect, $format)
    $font.Dispose()
    $format.Dispose()
}

# Black-green atmospheric background.
$background = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
    [System.Drawing.Point]::new(0, 0),
    [System.Drawing.Point]::new(0, $height),
    [System.Drawing.Color]::FromArgb(255, 8, 12, 13),
    [System.Drawing.Color]::FromArgb(255, 21, 48, 39))
$graphics.FillRectangle($background, 0, 0, $width, $height)

# Hazed green glow near the underground light.
$glowBrush = New-SolidBrush "#18372A"
$graphics.FillEllipse($glowBrush, 440, 680, 720, 720)

# Distant city silhouette.
$buildingBrush = New-SolidBrush "#090D0E"
$graphics.FillPolygon($buildingBrush, @(
    [System.Drawing.Point]::new(0, 1020),
    [System.Drawing.Point]::new(0, 700),
    [System.Drawing.Point]::new(180, 700),
    [System.Drawing.Point]::new(180, 610),
    [System.Drawing.Point]::new(330, 610),
    [System.Drawing.Point]::new(330, 770),
    [System.Drawing.Point]::new(470, 770),
    [System.Drawing.Point]::new(470, 520),
    [System.Drawing.Point]::new(620, 520),
    [System.Drawing.Point]::new(620, 790),
    [System.Drawing.Point]::new(790, 790),
    [System.Drawing.Point]::new(790, 650),
    [System.Drawing.Point]::new(920, 650),
    [System.Drawing.Point]::new(920, 780),
    [System.Drawing.Point]::new(1080, 780),
    [System.Drawing.Point]::new(1080, 560),
    [System.Drawing.Point]::new(1220, 560),
    [System.Drawing.Point]::new(1220, 750),
    [System.Drawing.Point]::new(1360, 750),
    [System.Drawing.Point]::new(1360, 630),
    [System.Drawing.Point]::new(1600, 630),
    [System.Drawing.Point]::new(1600, 1020)))

# Window and contamination marks.
$amber = New-SolidBrush "#C5A66A"
$red = New-SolidBrush "#B13A32"
$green = New-SolidBrush "#86A96A"
for ($i = 0; $i -lt 28; $i++) {
    $x = 80 + (($i * 113) % 1440)
    $y = 820 + (($i * 73) % 170)
    $brush = if ($i % 7 -eq 0) { $red } elseif ($i % 4 -eq 0) { $green } else { $amber }
    $graphics.FillRectangle($brush, $x, $y, 16, 9)
}

# Foreground ruins and containment cracks.
$ruinPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(255, 15, 18, 16), 22)
$graphics.DrawLine($ruinPen, 0, 1880, 260, 1780)
$graphics.DrawLine($ruinPen, 1600, 1880, 1340, 1790)
$foreground = New-SolidBrush "#070909"
$graphics.FillPolygon($foreground, @(
    [System.Drawing.Point]::new(0, 1960),
    [System.Drawing.Point]::new(1600, 1960),
    [System.Drawing.Point]::new(1600, 2400),
    [System.Drawing.Point]::new(0, 2400)))

# Top title block: compact, cinematic typography.
$titleBrush = New-SolidBrush "#E6E2D2"
$accentBrush = New-SolidBrush "#93A77B"
$labelBrush = New-SolidBrush "#BFC7B3"
$titleFont = [System.Drawing.FontFamily]::new("Georgia")
$smallFont = [System.Drawing.FontFamily]::new("Arial")

Add-Text "THE" 100 95 1400 54 "Arial" ([System.Drawing.FontStyle]::Bold) $labelBrush ([System.Drawing.StringAlignment]::Center)
Add-Text "PROMETHEUS" 100 170 1400 116 "Georgia" ([System.Drawing.FontStyle]::Bold) $titleBrush ([System.Drawing.StringAlignment]::Center)
Add-Text "PROJECT" 100 302 1400 136 "Georgia" ([System.Drawing.FontStyle]::Regular) $accentBrush ([System.Drawing.StringAlignment]::Center)

# Fine rules around the title.
$titleRule = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(210, 185, 190, 167), 3)
$graphics.DrawLine($titleRule, 260, 465, 620, 465)
$graphics.DrawLine($titleRule, 980, 465, 1340, 465)

# Bottom tagline and final-echo message.
$tagBrush = New-SolidBrush "#D8DCCB"
Add-Text "A BIOLOGICAL NIGHTMARE" 100 2030 1400 44 "Arial" ([System.Drawing.FontStyle]::Bold) $accentBrush ([System.Drawing.StringAlignment]::Center)
Add-Text "THE ROOTS REMEMBER" 100 2100 1400 68 "Georgia" ([System.Drawing.FontStyle]::Regular) $tagBrush ([System.Drawing.StringAlignment]::Center)
Add-Text "36 CHAPTERS  |  FINAL CHAPTER OUTLINE" 100 2230 1400 32 "Arial" ([System.Drawing.FontStyle]::Regular) $labelBrush ([System.Drawing.StringAlignment]::Center)

# Subtle vignette.
$vignette = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
    [System.Drawing.Point]::new(0, 0),
    [System.Drawing.Point]::new($width, 0),
    [System.Drawing.Color]::FromArgb(170, 0, 0, 0),
    [System.Drawing.Color]::FromArgb(20, 0, 0, 0))
$graphics.FillRectangle($vignette, 0, 0, 260, $height)
$vignette.Dispose()

$outputPath = Join-Path $outputDirectory "prometheus-project-cover.png"
$bitmap.Save($outputPath, [System.Drawing.Imaging.ImageFormat]::Png)

$graphics.Dispose()
$bitmap.Dispose()
$background.Dispose()
$buildingBrush.Dispose()
$amber.Dispose()
$red.Dispose()
$green.Dispose()
$ruinPen.Dispose()
$foreground.Dispose()
$titleBrush.Dispose()
$accentBrush.Dispose()
$labelBrush.Dispose()
$titleRule.Dispose()
$tagBrush.Dispose()
$glowBrush.Dispose()
$titleFont.Dispose()
$smallFont.Dispose()

Write-Output $outputPath
