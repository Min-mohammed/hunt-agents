auditpol /get /category:*
Get-WinEvent -ListLog Security | Select-Object LogName, @{ n = 'SizeMB'; e = { [int] ($_.MaximumSizeInBytes / 1MB) } }, RecordCount, LogMode
(Get-WinEvent -LogName Security -Oldest -MaxEvents 1).TimeCreated
