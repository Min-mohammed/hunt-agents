$id     = '{31B2F340-016D-11D2-945F-00C04FB984F9}'      # Default Domain Policy. The one for controllers is {6AC1786C-016F-11D2-945F-00C04FB984F9}
$domain = Get-ADDomain
$policy = Get-ADObject "CN=$id,CN=Policies,CN=System,$($domain.DistinguishedName)" -Properties versionNumber -Server $env:COMPUTERNAME
$file   = "$((Get-SmbShare SYSVOL).Path)\$($domain.DNSRoot)\Policies\$id\GPT.INI"
$new    = $policy.versionNumber + 65537      # one up for the settings of machines, and one up for those of people
(Get-Content $file) -replace '^Version=.*', "Version=$new" | Set-Content $file
Set-ADObject $policy.DistinguishedName -Replace @{ versionNumber = $new } -Server $env:COMPUTERNAME
Get-Content $file
