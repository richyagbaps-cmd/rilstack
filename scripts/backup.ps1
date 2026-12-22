# Run every night by Windows Task Scheduler ("Rick Investments backup").
$folder = "$env:USERPROFILE\RickBackups"
New-Item -ItemType Directory -Force $folder | Out-Null
Set-Location (Split-Path $PSScriptRoot)
$output = & cmd /c "vercel.cmd env run -e production -- node scripts/backup.ts save `"$folder`" 2>&1"
$saved = $output | Where-Object { "$_" -like "Saved * records to *" }
$line = if ($saved) { "$saved" } else { "FAILED: " + (($output | Select-Object -Last 3) -join " ") }
# Never keep a connection address in the log.
$line = $line -replace 'postgres(ql)?://\S+', '(address hidden)'
"$(Get-Date -Format 'yyyy-MM-dd HH:mm')  $line" | Out-File "$folder\log.txt" -Append -Encoding ascii
if (-not $saved) { exit 1 }
# Once a month the newest copy is restored into a scratch database to prove it works.
$check = & cmd /c "vercel.cmd env run -e production -- node scripts/backup.ts verify `"$folder`" 2>&1"
$checkLine = (($check | Select-Object -Last 1) -join " ") -replace 'postgres(ql)?://\S+', '(address hidden)'
"$(Get-Date -Format 'yyyy-MM-dd HH:mm')  $checkLine" | Out-File "$folder\log.txt" -Append -Encoding ascii
