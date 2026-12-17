Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot "..\build"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

$S = 256
$bmp = New-Object System.Drawing.Bitmap $S, $S
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

function New-RoundRect($x, $y, $w, $h, $r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

# fundo arredondado escuro
$bg = New-RoundRect 24 24 208 208 52
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Point 0, 24), (New-Object System.Drawing.Point 0, 232),
  [System.Drawing.Color]::FromArgb(255, 26, 34, 47),
  [System.Drawing.Color]::FromArgb(255, 13, 18, 25))
$g.FillPath($brush, $bg)

# contorno dourado suave
$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 200, 162, 77)), 4
$g.DrawPath($pen, $bg)

# triângulo de "play" dourado
$gold = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 224, 168, 88))
$play = New-Object System.Drawing.Drawing2D.GraphicsPath
$play.AddPolygon(
  [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF 106, 76),
    (New-Object System.Drawing.PointF 106, 180),
    (New-Object System.Drawing.PointF 186, 128)))
$g.FillPath($gold, $play)

# linha de "download" (seta para baixo)
$penDown = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 243, 237, 224)), 12
$penDown.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$penDown.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$g.DrawLine($penDown, 128, 172, 128, 214)
$g.DrawLine($penDown, 106, 194, 128, 214)
$g.DrawLine($penDown, 150, 194, 128, 214)

$bmp.Save((Join-Path $dir "icon.png"), [System.Drawing.Imaging.ImageFormat]::Png)

# empacota o PNG num container .ico (formato 256x256 PNG-compressed)
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$pngBytes = $ms.ToArray()
$out = [System.IO.File]::Create((Join-Path $dir "icon.ico"))
$bw = New-Object System.IO.BinaryWriter($out)
$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1)      # ICONDIR
$bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0) # 256x256
$bw.Write([UInt16]1); $bw.Write([UInt16]32)                            # planes, bpp
$bw.Write([UInt32]$pngBytes.Length)                                    # bytesInRes
$bw.Write([UInt32]22)                                                  # offset
$bw.Write($pngBytes)
$bw.Close(); $out.Close()
$g.Dispose(); $bmp.Dispose(); $ms.Dispose()
Write-Host "icon.png e icon.ico gerados em $dir"