param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
[System.IO.Directory]::CreateDirectory($Destination) | Out-Null
$icon = [System.Drawing.Image]::FromFile((Join-Path $PSScriptRoot '..\icon.png'))
try {
    $logos = @{ StoreLogo = 50; Square44x44Logo = 44; Square150x150Logo = 150 }
    foreach ($name in $logos.Keys) {
        $size = $logos[$name]
        $image = [System.Drawing.Bitmap]::new($size, $size)
        $canvas = [System.Drawing.Graphics]::FromImage($image)
        try {
            $canvas.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $canvas.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $canvas.DrawImage($icon, 0, 0, $size, $size)
            $image.Save((Join-Path $Destination "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        } finally {
            $canvas.Dispose()
            $image.Dispose()
        }
    }
} finally {
    $icon.Dispose()
}
