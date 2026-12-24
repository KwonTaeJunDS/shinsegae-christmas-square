# 캡처에서 한 영역을 원본 크기 그대로(또는 배율을 줘서) 잘라 저장한다. 글자가 문자로 읽히는지 볼 때 쓴다.
# 사용: powershell -ExecutionPolicy Bypass -File tools/crop.ps1 -Src shots/a.png -Dst shots/a_crop.png -X 640 -Y 200 -W 1000 -H 620 [-Scale 2]
param([string]$Src, [string]$Dst, [int]$X = 0, [int]$Y = 0, [int]$W = 1000, [int]$H = 620, [double]$Scale = 1)
Add-Type -AssemblyName System.Drawing
$srcPath = (Resolve-Path $Src).Path
$dstPath = Join-Path (Get-Location).Path $Dst
if ([System.IO.Path]::IsPathRooted($Dst)) { $dstPath = $Dst }
$img = [System.Drawing.Image]::FromFile($srcPath)
$ow = [int]($W * $Scale); $oh = [int]($H * $Scale)
$bmp = New-Object System.Drawing.Bitmap($ow, $oh)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$g.DrawImage($img, (New-Object System.Drawing.Rectangle(0, 0, $ow, $oh)), (New-Object System.Drawing.Rectangle($X, $Y, $W, $H)), [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose(); $img.Dispose()
$bmp.Save($dstPath, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
Write-Output "saved $Dst ($ow x $oh)"
