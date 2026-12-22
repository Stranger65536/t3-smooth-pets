$ErrorActionPreference = 'Stop'
$manifestPath = Join-Path $PSScriptRoot 'plugin.json'
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$entries = @($manifest.entries.web) + @($manifest.entries.styles) + @($manifest.assets)
$files = @($manifestPath)
foreach ($entry in $entries) {
    if ([string]::IsNullOrEmpty($entry)) { continue }
    $file = Join-Path $PSScriptRoot $entry
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "Missing extension entry $entry"
    }
    $files += $file
}
$dist = Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$archive = Join-Path $dist "t3-smooth-pets-$($manifest.version).zip"
Compress-Archive -LiteralPath $files -DestinationPath $archive -Force
Get-FileHash -LiteralPath $archive -Algorithm SHA256
