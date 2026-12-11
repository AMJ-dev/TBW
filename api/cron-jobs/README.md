# Scheduled credit repayment checks

`update-credit-delinquency.php` records repayment due dates for approved credit applications and marks unpaid balances overdue after the tier's grace period.

Run it once each day at 01:00 in the `Africa/Lagos` timezone. The Windows machine for this project now has a `TBW Credit Delinquency` Task Scheduler task registered for 01:00 daily. It runs under the current Windows account and needs that account logged in.

For another Windows XAMPP installation, run `install-credit-delinquency-task.ps1` in PowerShell. It creates or updates the daily task under the current Windows login. The account must be logged in when the job runs.

The equivalent Task Scheduler action is:

- Program: `C:\xampp\php\php.exe`
- Arguments: `C:\xampp\htdocs\tbw\api\cron-jobs\update-credit-delinquency.php`
- Start in: `C:\xampp\htdocs\tbw`
- Trigger: Daily at 01:00

On a Linux host, use this crontab entry and replace the paths with the deployment paths:

```cron
0 1 * * * /usr/bin/php /var/www/tbw/api/cron-jobs/update-credit-delinquency.php
```

The job writes its run summary to `api/logs/credit-delinquency.log`.
