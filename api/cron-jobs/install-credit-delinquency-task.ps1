param(
    [string] $PhpPath = "C:\xampp\php\php.exe"
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$jobPath = Join-Path $PSScriptRoot "update-credit-delinquency.php"
$taskName = "TBW Credit Delinquency"

if (-not (Test-Path -LiteralPath $PhpPath -PathType Leaf)) {
    throw "PHP CLI was not found at '$PhpPath'. Pass the path to php.exe with -PhpPath."
}

$action = New-ScheduledTaskAction `
    -Execute $PhpPath `
    -Argument ('"' + $jobPath + '"') `
    -WorkingDirectory $projectRoot
$trigger = New-ScheduledTaskTrigger -Daily -At "1:00AM"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal `
    -UserId "$env:USERDOMAIN\$env:USERNAME" `
    -LogonType Interactive `
    -RunLevel Limited

Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Principal $principal `
    -Description "Updates approved credit repayment due dates and overdue balances for TBW." `
    -Force | Select-Object TaskName, State
