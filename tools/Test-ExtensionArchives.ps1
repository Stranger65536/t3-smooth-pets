param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot '../dist')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
$manifest = Get-Content -LiteralPath (Join-Path $root 'plugin.json') -Raw | ConvertFrom-Json
$expectedEntries = @('plugin.json', 'LICENSE', 'MASCOT-SOURCES.txt') + @($manifest.entries.web) + @($manifest.entries.styles) + @($manifest.assets)

foreach ($suffix in @('', '-agent')) {
    $name = "t3-smooth-pets-$($manifest.version)$suffix.zip"
    $path = Join-Path $OutputDirectory $name
    $archive = [IO.Compression.ZipFile]::OpenRead($path)
    try {
        if ($archive.Entries.Count -ne $expectedEntries.Count -or (Compare-Object $expectedEntries @($archive.Entries.FullName) -CaseSensitive)) {
            throw "$name contains unexpected or missing entries"
        }
        $reader = [IO.StreamReader]::new($archive.GetEntry('plugin.json').Open())
        try { $packaged = $reader.ReadToEnd() | ConvertFrom-Json }
        finally { $reader.Dispose() }
        $permissions = @($manifest.permissions)
        if ($suffix) { $permissions += 'agent' }
        if ($packaged.version -cne $manifest.version -or ($packaged.permissions -join ',') -cne ($permissions -join ',')) {
            throw "$name has an incorrect version or permission set"
        }
        foreach ($entry in $archive.Entries) {
            $stream = $entry.Open()
            try { $stream.CopyTo([IO.Stream]::Null) }
            finally { $stream.Dispose() }
        }
        Write-Output "Verified $name"
    }
    finally { $archive.Dispose() }
}
