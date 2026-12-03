# Non-destructive on-device baseline for MU Weather.
# Measures cold-start intent timings, resident memory, gfx frame stats,
# job/alarm state and cache size for the currently installed package.
# Usage: powershell -File scripts/measure/device-baseline.ps1 [label]
param([string]$Label = 'baseline')

$adb = 'E:\Dev\android-sdk\platform-tools\adb.exe'
$pkg = 'com.avithegod.muweather'
$outDir = Join-Path (Get-Location) 'docs/v1.7.0/measurements'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$log = Join-Path $outDir "device-$Label.txt"

function Adb([string[]]$adbArgs) {
  $text = (& $adb @adbArgs 2>&1 | Out-String)
  return @($text -split "`r?`n")
}

function Append([string] $text) {
  Add-Content -Path $log -Value $text -Encoding utf8
  Write-Output $text
}

"# Device baseline: $Label" | Set-Content -Path $log -Encoding utf8
Append "captured: $(Get-Date -Format o)"
Append ('device: ' + ((Adb -adbArgs @('shell', 'getprop', 'ro.product.model'))[0]).Trim())
Append ('android: ' + ((Adb -adbArgs @('shell', 'getprop', 'ro.build.version.release'))[0]).Trim())
$pkgInfo = Adb -adbArgs @('shell', 'dumpsys', 'package', $pkg)
Append ('installed: ' + (($pkgInfo | Where-Object { $_ -match 'versionName=|versionCode=' } | Select-Object -First 2) -join ' '))

# Cold start: -S force-stops the app before each start, so LaunchState is COLD.
# Plain `-W` can report TotalTime 0 when an existing task is merely resumed.
$activity = "$pkg/com.avithegod.muweather.MainActivity"
$starts = @()
for ($i = 1; $i -le 5; $i += 1) {
  Start-Sleep -Milliseconds 1200
  $result = Adb -adbArgs @('shell', 'am', 'start', '-S', '-W', '-n', $activity)
  $line = (($result | Where-Object { $_ -match 'ThisTime|TotalTime|WaitTime' }) -join ' | ')
  $starts += "run ${i}: $line"
  Start-Sleep -Seconds 3
}
Append '## Cold start (am start -W, 5 runs, force-stop between each)'
Append ($starts -join "`n")

Append '## Memory after the app is foregrounded'
$mem = Adb -adbArgs @('shell', 'dumpsys', 'meminfo', $pkg)
Append (($mem | Where-Object { $_ -match 'TOTAL|RSS|PSS|PRIVATE DIRTY|JAVA HEAP|OBJECTS|VIEW|ACTIVITIES' } | Select-Object -First 18) -join "`n")

Append '## Frame stats (dumpsys gfxinfo)'
$gfx = Adb -adbArgs @('shell', 'dumpsys', 'gfxinfo', $pkg, 'framestats')
Append (($gfx | Select-Object -First 30) -join "`n")

Append '## Scheduled jobs and alarms for the package'
$jobs = Adb -adbArgs @('shell', 'dumpsys', 'jobscheduler')
Append (($jobs | Where-Object { $_ -match [regex]::Escape($pkg) } | Select-Object -First 15) -join "`n")
$alarms = Adb -adbArgs @('shell', 'dumpsys', 'alarm')
Append (($alarms | Where-Object { $_ -match [regex]::Escape($pkg) } | Select-Object -First 15) -join "`n")

Append '## App-private storage (may be unavailable without root/run-as)'
Append ((Adb -adbArgs @('shell', 'du', '-sh', "/data/data/$pkg")) -join "`n")
Append ((Adb -adbArgs @('shell', 'run-as', $pkg, 'du', '-sh', '.')) -join "`n")

Append "saved to $log"
