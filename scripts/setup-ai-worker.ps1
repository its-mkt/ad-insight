# ad-insight — AI 요약 대기 줄 처리(scripts/ai-insight-worker.mjs)를 Windows 작업 스케줄러에 등록한다 (2026-12-03)
# 30분마다, 이 Windows 사용자가 로그인해 있을 때 창 없이 실행한다 — Claude Code 로그인(구독)이 이 사용자에게 있어야 한다.
# 처음 한 번: node scripts/ai-insight-worker.mjs --init → 출력된 SHA-256 값을 DB ai_worker_keys 에 넣는다.
# 지우기: Unregister-ScheduledTask -TaskName AdInsight-AI-Worker -Confirm:$false

$TaskName = 'AdInsight-AI-Worker'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$NodePath = (Get-Command node).Source
$TargetScript = Join-Path $ScriptDir 'ai-insight-worker.mjs'

if (-not (Test-Path $TargetScript)) { Write-Error "ai-insight-worker.mjs 를 찾을 수 없습니다: $TargetScript"; exit 1 }

# conhost --headless: 30분마다 콘솔 창이 깜빡이지 않게 한다
$Action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$NodePath`" `"$TargetScript`"" -WorkingDirectory $ScriptDir
$Trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(5) -RepetitionInterval (New-TimeSpan -Minutes 30)
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 25)
$Principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Principal $Principal -Description 'ad-insight AI 요약 대기 줄을 Claude Code(구독)로 채운다 — 30분마다' | Out-Null

Write-Host "[$TaskName] 30분마다 실행하도록 등록했습니다. 기록: $env:LOCALAPPDATA\ad-insight\ai-worker.log"
