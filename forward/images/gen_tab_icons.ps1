Add-Type -AssemblyName System.Drawing
$dir = $PSScriptRoot
$size = 81

# gray (unselected)
$gray = [System.Drawing.Color]::FromArgb(255, 153, 153, 153)
# green (selected)
$green = [System.Drawing.Color]::FromArgb(255, 7, 193, 96)

$b = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($b)

$g.Clear($gray)
$b.Save("$dir\tab-home.png", [System.Drawing.Imaging.ImageFormat]::Png)
$b.Save("$dir\tab-store.png", [System.Drawing.Imaging.ImageFormat]::Png)
$b.Save("$dir\tab-task.png", [System.Drawing.Imaging.ImageFormat]::Png)
$b.Save("$dir\tab-stats.png", [System.Drawing.Imaging.ImageFormat]::Png)

$g.Clear($green)
$b.Save("$dir\tab-home-active.png", [System.Drawing.Imaging.ImageFormat]::Png)
$b.Save("$dir\tab-store-active.png", [System.Drawing.Imaging.ImageFormat]::Png)
$b.Save("$dir\tab-task-active.png", [System.Drawing.Imaging.ImageFormat]::Png)
$b.Save("$dir\tab-stats-active.png", [System.Drawing.Imaging.ImageFormat]::Png)

$g.Dispose()
$b.Dispose()
Get-ChildItem "$dir\tab-*.png" | ForEach-Object { "$($_.Name) $([math]::Round($_.Length/1KB, 2)) KB" }
