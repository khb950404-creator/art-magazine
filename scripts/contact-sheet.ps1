# data/candidates.json 의 후보 썸네일을 번호 붙은 모음 이미지(밀착 인화지)로 만든다.
# Claude가 이 이미지를 보고 실을 작품을 고르고 설명을 쓴다. 그림을 보지 않고 설명을 지어내지 않기 위해서다.
#
# 실행: powershell -File scripts/contact-sheet.ps1
# 결과: sheets/sheet-1.jpg, sheet-2.jpg ... (한 장에 60개, 가로 10 x 세로 6)
# 번호는 candidates.json 의 순서(0부터)와 같다.

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$candidates = Get-Content (Join-Path $root "data/candidates.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$sheetDir = Join-Path $root "sheets"
$thumbDir = Join-Path $sheetDir "thumbs"
New-Item -ItemType Directory -Force $thumbDir | Out-Null
Get-ChildItem $sheetDir -Filter "sheet-*.jpg" | Remove-Item

$tile = 180
$columns = 10
$rows = 6
$perSheet = $columns * $rows
$font = New-Object System.Drawing.Font("Arial", 13, [System.Drawing.FontStyle]::Bold)
$labelBack = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(220, 0, 0, 0))

# 썸네일은 작은 크기로 받는다. ArtStation은 smaller_square(약 400px), 위키미디어는 320px.
function Get-SmallThumbUrl($item) {
    if ($item.source -eq "ArtStation") { return $item.thumb -replace "/small_square/", "/smaller_square/" }
    return $item.thumb -replace "/800px-", "/320px-"
}

$client = New-Object System.Net.WebClient
for ($i = 0; $i -lt $candidates.Count; $i++) {
    $path = Join-Path $thumbDir "$i.jpg"
    if (Test-Path $path) { continue }
    $client.Headers["User-Agent"] = "Mozilla/5.0 (personal art magazine)"
    try { $client.DownloadFile((Get-SmallThumbUrl $candidates[$i]), $path) }
    catch { Write-Warning "썸네일 실패 $i" }
}

$sheetCount = [Math]::Ceiling($candidates.Count / $perSheet)
for ($s = 0; $s -lt $sheetCount; $s++) {
    $sheet = New-Object System.Drawing.Bitmap ($columns * $tile), ($rows * $tile)
    $g = [System.Drawing.Graphics]::FromImage($sheet)
    $g.Clear([System.Drawing.Color]::FromArgb(30, 30, 30))
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    for ($k = 0; $k -lt $perSheet; $k++) {
        $index = $s * $perSheet + $k
        if ($index -ge $candidates.Count) { break }
        $x = ($k % $columns) * $tile
        $y = [Math]::Floor($k / $columns) * $tile
        $path = Join-Path $thumbDir "$index.jpg"
        if (Test-Path $path) {
            try {
                $img = [System.Drawing.Image]::FromFile($path)
                # 정사각형 칸에 가운데를 잘라 채운다.
                $side = [Math]::Min($img.Width, $img.Height)
                $src = New-Object System.Drawing.Rectangle ([int](($img.Width - $side) / 2)), ([int](($img.Height - $side) / 2)), $side, $side
                $dst = New-Object System.Drawing.Rectangle $x, $y, ($tile - 2), ($tile - 2)
                $g.DrawImage($img, $dst, $src, [System.Drawing.GraphicsUnit]::Pixel)
                $img.Dispose()
            } catch { }
        }
        $g.FillRectangle($labelBack, $x, $y, 40, 20)
        $g.DrawString("$index", $font, [System.Drawing.Brushes]::White, ($x + 2), ($y + 1))
    }
    $g.Dispose()
    $out = Join-Path $sheetDir ("sheet-{0}.jpg" -f ($s + 1))
    $sheet.Save($out, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    $sheet.Dispose()
    Write-Output $out
}
