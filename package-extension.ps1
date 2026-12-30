param(
    [ValidateSet('Manual', 'Agent')]
    [string]$Edition = 'Manual',
    [string]$OutputDirectory = (Join-Path $PSScriptRoot 'dist')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'plugin.json') -Raw | ConvertFrom-Json
$entries = @('plugin.json', 'LICENSE', 'MASCOT-SOURCES.txt') + @($manifest.entries.web) + @($manifest.entries.styles) + @($manifest.assets)
$dist = $OutputDirectory
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$suffix = if ($Edition -eq 'Agent') { '-agent' } else { '' }
$archive = Join-Path $dist "t3-smooth-pets-$($manifest.version)$suffix.zip"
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
        if ($entry -eq 'plugin.json' -and $Edition -eq 'Agent') {
            $manifest.permissions = @($manifest.permissions) + @('agent')
            $writer = [IO.StreamWriter]::new($zip.CreateEntry($entry).Open(), [Text.UTF8Encoding]::new($false))
            try { $writer.Write(($manifest | ConvertTo-Json -Depth 12)) } finally { $writer.Dispose() }
        } elseif ($entry -eq 'pet-creator.js' -and $Edition -eq 'Agent') {
            $source = Get-Content -LiteralPath $file -Raw
            if (!$source.Contains('const PET_AGENT_EDITION = false;')) { throw 'Missing agent edition switch' }
            $writer = [IO.StreamWriter]::new($zip.CreateEntry($entry).Open(), [Text.UTF8Encoding]::new($false))
            try { $writer.Write($source.Replace('const PET_AGENT_EDITION = false;', 'const PET_AGENT_EDITION = true;')) }
            finally { $writer.Dispose() }
        } else {
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file, $entry) | Out-Null
        }
    }
} finally {
    $zip.Dispose()
}
Move-Item -LiteralPath $temp -Destination $archive -Force
Get-FileHash -LiteralPath $archive -Algorithm SHA256
