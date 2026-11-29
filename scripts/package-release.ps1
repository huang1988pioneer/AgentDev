param([Parameter(Mandatory)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$output = [IO.Directory]::CreateDirectory($OutputDirectory).FullName
$stage = [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ("echo-release-" + [guid]::NewGuid()))).FullName
Push-Location $root
try {
    npm.cmd ci
    if ($LASTEXITCODE) { throw 'npm ci failed' }
    npm.cmd test
    if ($LASTEXITCODE) { throw 'Backend tests failed' }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Web build failed' }

    $service = New-Item -ItemType Directory -Path (Join-Path $stage 'service')
    Copy-Item dist,server,package.json,package-lock.json,README.md -Destination $service -Recurse
    Compress-Archive -Path "$service/*" -DestinationPath (Join-Path $output 'EchoDesk-service.zip') -Force

    $desktop = Join-Path $stage 'desktop'
    dotnet publish desktop/EchoDesk.csproj -c Release -r win-x64 --self-contained true -o $desktop
    if ($LASTEXITCODE) { throw 'Windows desktop publish failed' }
    Compress-Archive -Path "$desktop/*" -DestinationPath (Join-Path $output 'EchoDesk-windows-x64.zip') -Force

    & ./android/gradlew.bat -p android assembleDebug
    if ($LASTEXITCODE) { throw 'Android build failed' }
    Copy-Item android/app/build/outputs/apk/debug/app-debug.apk (Join-Path $output 'EchoDesk-android-debug.apk')
} finally {
    Pop-Location
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    if ([IO.Path]::GetDirectoryName($resolved) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and
        [IO.Path]::GetFileName($resolved) -match '^echo-release-[0-9a-f-]{36}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
