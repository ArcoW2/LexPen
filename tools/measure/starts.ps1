param([int]$Runs = 4, [string]$Exe = "$PSScriptRoot\app\LexPen.exe")
$log = "$PSScriptRoot\data\State\stalls.log"
$env:LEXPEN_DATA = "$PSScriptRoot\data"
for ($i = 1; $i -le $Runs; $i++) {
  $before = if (Test-Path $log) { (Get-Content $log).Count } else { 0 }
  $p = Start-Process $Exe -ArgumentList "`"$PSScriptRoot\work\small.md`"" -PassThru
  $deadline = (Get-Date).AddSeconds(40); $line = $null
  while ((Get-Date) -lt $deadline -and -not $line) {
    Start-Sleep -Milliseconds 300
    if (Test-Path $log) { $line = Get-Content $log | Select-Object -Skip $before | Where-Object { $_ -match '  start  ' } | Select-Object -First 1 }
  }
  Write-Output ("run {0}: {1}" -f $i, ($line ?? 'no start line'))
  Start-Sleep -Milliseconds 1500
  $null = $p.CloseMainWindow()
  if (-not $p.WaitForExit(15000)) { Stop-Process -Id $p.Id -Force; Write-Output "  stopped by id" }
  Start-Sleep -Seconds 2
}
