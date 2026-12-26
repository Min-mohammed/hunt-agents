& {
$Action = 'look'                    # 'look', 'stop' or 'undo'
$File   = '.\ntauth-before.txt'     # the certificates are saved here before anything is removed. Keep it safe

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if ($Action -notin 'look', 'stop', 'undo') { throw "There is no action called '$Action'." }
Import-Module ActiveDirectory
$dc    = (Get-ADDomain).PDCEmulator
$store = "CN=NTAuthCertificates,CN=Public Key Services,CN=Services,$((Get-ADRootDSE -Server $dc).configurationNamingContext)"
$empty = [byte[]] (, 0)

function Get-Trusted([string] $From) {   # the authorities whose certificates may be used to sign in
    @((Get-ADObject $store -Server $From -Properties cACertificate).cACertificate | Where-Object { $_.Length -gt 1 } | ForEach-Object { New-Object Security.Cryptography.X509Certificates.X509Certificate2 (, [byte[]] $_) })
}
$now = @(Get-Trusted $dc)
"May sign people in: $(if ($now) { ($now | ForEach-Object { "$($_.Subject) [$($_.Thumbprint)]" }) -join '; ' } else { 'no authority' })"

if ($Action -eq 'stop' -and $now) {
    if (Test-Path $File) { throw "$File exists already. Move it away first, so that it isn't overwritten." }
    $now | ForEach-Object { [Convert]::ToBase64String($_.RawData) } | Set-Content $File -Encoding ASCII
    if (@(Get-Content $File).Count -ne $now.Count) { throw "Couldn't save $File, so nothing was changed." }
    Set-ADObject $store -Server $dc -Replace @{ cACertificate = $empty }   # the attribute can't be empty, so one zero byte takes the place
}
if ($Action -eq 'undo') {
    $old = @(Get-Content $File | Where-Object { $_ } | ForEach-Object { , [Convert]::FromBase64String($_) })
    if (-not $old) { throw "$File is empty." }
    Set-ADObject $store -Server $dc -Replace @{ cACertificate = $old }
}
$want = @(Get-Trusted $dc | ForEach-Object { $_.Thumbprint })

# Each controller in the forest works from its own copy. Show what each one has, and after a change bring it up to date now
$have = {
    param($Want, $Changed)
    if ($Changed) { certutil -pulse | Out-Null }
    for ($i = 0; $i -lt 30; $i++) {
        $got = @(Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\EnterpriseCertificates\NTAuth\Certificates' -ErrorAction SilentlyContinue | ForEach-Object { $_.PSChildName })
        if (-not $Changed -or -not (Compare-Object @($got) @($Want))) { break }
        if ($i -eq 5) { gpupdate /target:computer /force /wait:0 | Out-Null }      # it works on by itself. Waiting for it could take ten minutes
        Start-Sleep -Seconds 1
    }
    # The Kerberos service of a controller looks at the controller's own certificate when it starts, and then only now and then. Until it did, it still accepts a key that is tied to an account after a stop, and it may refuse everybody after the undo
    if ($Changed -and -not (Compare-Object @($got) @($Want))) { Get-Service Kdc | Where-Object Status -eq 'Running' | Restart-Service -Force -WarningAction SilentlyContinue }
    $got
}
foreach ($d in (Get-ADForest -Server $dc).Domains) {
    try { $names = @((Get-ADDomainController -Filter * -Server $d).HostName) } catch { "${d}: NO ANSWER, so look at the controllers there by hand. $($_.Exception.Message)"; continue }
    foreach ($c in $names) {
        try {
            if ($Action -ne 'look' -and $c -ne $dc) { try { Sync-ADObject -Object $store -Source $dc -Destination $c } catch { } }      # what counts is what it says below
            $ask = @($want), ($Action -ne 'look')
            $got = @(if ($c -like "$env:COMPUTERNAME.*") { & $have @ask } else { Invoke-Command -ComputerName $c -ScriptBlock $have -ArgumentList $ask })
            $is  = if ($got) { "accepts certificates from $($got.Count) $(if ($got.Count -eq 1) { 'authority' } else { 'authorities' })" } else { 'refuses sign-ins with a certificate or a key' }
            "${c}: $is$(if (Compare-Object @($got) @($want)) { ', NOT the list above yet. Run gpupdate /force there, and then this script again' })"
        } catch { "${c}: FAILED. $($_.Exception.Message)" }
    }
    if ($Action -ne 'undo') {      # a certificate that was tied to an account by hand needs no list when it comes over LDAPS
        try {
            $tied = @(Get-ADObject -LDAPFilter '(altSecurityIdentities=X509:*)' -Server $d -Properties sAMAccountName, adminCount | Sort-Object { $_.adminCount -ne 1 }, sAMAccountName)
            if ($tied) { "NOTE: $($tied.Count) accounts in $d have a certificate tied to them by hand: $(($tied.sAMAccountName | Select-Object -First 10) -join ', ')$(if ($tied.Count -gt 10) { ' and others' }). It still gets in over LDAPS while the list is empty, so take it off. The next step on the page does that" }
        } catch { "${d}: NO ANSWER about certificates that are tied to accounts. $($_.Exception.Message)" }
    }
}
}
