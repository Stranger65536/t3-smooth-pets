$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'plugin.json') -Raw | ConvertFrom-Json
$entries = @('plugin.json', 'MASCOT-SOURCES.txt') + @($manifest.entries.web) + @($manifest.entries.styles) + @($manifest.assets)
$dist = Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$archive = Join-Path $dist "t3-smooth-pets-$($manifest.version).zip"
$temp = Join-Path $dist "$([guid]::NewGuid()).tmp"
$zip = [IO.Compression.ZipFile]::Open($temp, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $entries) {
        if ([string]::IsNullOrEmpty($entry)) { continue }
        if ($entry -notmatch '^[A-Za-z0-9_/-][A-Za-z0-9_./-]*$' -or $entry.StartsWith('/') -or $entry.Contains('..')) {
            throw "Invalid extension entry $entry"
        }
        $file = Join-Path $PSScriptRoot $entry
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing extension entry $entry" }
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file, $entry) | Out-Null
    }
} finally {
    $zip.Dispose()
}
Move-Item -LiteralPath $temp -Destination $archive -Force
Get-FileHash -LiteralPath $archive -Algorithm SHA256
