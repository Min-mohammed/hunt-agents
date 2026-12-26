& {
$Days = 30                      # how far back
$File = '.\certificates.csv'    # everything it finds. The screen shows the ones to look at first

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first.' }
$config = (New-Object -ComObject CertificateAuthority.Config).GetConfig(3)      # the authority on this machine
$view   = New-Object -ComObject CertificateAuthority.View
$view.OpenConnection($config)
$want = 'Request.RequestID', 'Request.RequesterName', 'CertificateTemplate', 'NotBefore', 'SerialNumber', 'RawCertificate'
$view.SetResultColumnCount($want.Count)
foreach ($c in $want) { $view.SetResultColumn($view.GetColumnIndex(0, $c)) }
$view.SetRestriction($view.GetColumnIndex(0, 'Request.Disposition'), 1, 0, 20)      # 1 is "equals", 20 is "issued"
$view.SetRestriction($view.GetColumnIndex(0, 'NotBefore'), 16, 0, (Get-Date).AddDays(-$Days))      # 16 is "later than"
$names = @{}      # templates of newer versions are stored by number
Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Cryptography\CertificateTemplateCache' -ErrorAction SilentlyContinue | ForEach-Object { $names["$($_.GetValue('msPKI-Cert-Template-OID'))"] = $_.PSChildName }
$logon = '2B-06-01-05-05-07-03-02', '2B-06-01-04-01-82-37-14-02-02', '2B-06-01-05-02-03-04', '55-1D-25-00'      # purposes that let somebody sign in, as a certificate writes them

# Every name that belongs to the account that asked. In many companies the sign-in name differs from the account name, so ask the directory
$forest = $null; try { foreach ($r in ([ADSI] 'GC:').psbase.Children) { $forest = $r } } catch { }
$known  = @{}
function Get-Own([string] $Who) {
    if (-not $known.ContainsKey($Who)) {
        $sam  = $Who.Split('\')[-1].TrimEnd('$'); $mine = @($sam)
        try {
            $sid  = (New-Object Security.Principal.NTAccount $Who).Translate([Security.Principal.SecurityIdentifier]).Value
            $find = New-Object DirectoryServices.DirectorySearcher ($forest, "(objectSid=$sid)", [string[]] ('userPrincipalName', 'dNSHostName', 'mail', 'cn', 'distinguishedName', 'primaryGroupID'))
            $a    = $find.FindOne().Properties
            $at   = ("$($a['distinguishedname'])" -split '(?<!\\),' | Where-Object { $_ -like 'DC=*' } | ForEach-Object { $_.Substring(3) }) -join '.'
            $mine += $sid, "$sam@$at", "$sam`$@$at", "$sam.$at" + @('userprincipalname', 'dnshostname', 'mail', 'cn' | ForEach-Object { "$($a[$_])" } | Where-Object { $_ })
            if ("$($a['primarygroupid'])" -in '516', '521') { $mine += $at, $Who.Split('\')[0] }      # a domain controller also speaks for its domain
        } catch { }      # an account that is gone has no other names
        $known[$Who] = $mine
    }
    $known[$Who]
}

$rows = $view.OpenView(); $n = 0; $bad = @()
$list = @(while ($rows.Next() -ne -1) {
    if (++$n % 200 -eq 0) { Write-Progress 'Reading certificates' "$n so far" }
    $v = @{}; $i = 0; $cols = $rows.EnumCertViewColumn()
    while ($cols.Next() -ne -1) { $v[$want[$i]] = $cols.GetValue(1); $i++ }
    $raw   = "$($v.RawCertificate)"
    $cert  = try { if ($raw) { New-Object Security.Cryptography.X509Certificates.X509Certificate2 (, [Convert]::FromBase64String($raw)) } } catch { $null }
    if (-not $cert) { $bad += $v.'Request.RequestID'; continue }      # one that can't be read must not stop the rest
    $asked = $v.'Request.RequesterName'
    $uses  = @($cert.Extensions | Where-Object { $_.Oid.Value -in '2.5.29.37', '1.3.6.1.4.1.311.21.10' } | ForEach-Object { [BitConverter]::ToString($_.RawData) })
    $signs = -not $uses -or @($uses | Where-Object { $u = $_; $logon | Where-Object { $u.Contains($_) } }).Count -gt 0      # without any purpose it is good for everything
    # Windows signs in the names in this field. Only without them does the subject count
    $field = $cert.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.17' }
    $on    = @(if ($field) { $field.Format($true) -split '\r?\n' | Where-Object { $_ -match '=' } | ForEach-Object { $_.Substring($_.IndexOf('=') + 1).Trim() -replace '^tag:microsoft\.com,[\d-]+:sid:' } | Where-Object { $_ -and $_ -notmatch '^([0-9a-f]{2} ){8,}[0-9a-f]{2}$' } })
    if (-not $on) { $on = @($cert.GetNameInfo('SimpleName', $false)) }
    $mine  = @(Get-Own $asked)
    [pscustomobject]@{
        Look = $(if ($on | Where-Object { $_ -notin $mine }) { 'OTHER NAME' } else { '' }); SignsIn = [bool] $signs; Asked = $asked; NameOnIt = $on -join ', '; Subject = $cert.Subject
        Template = $(if ($names["$($v.CertificateTemplate)"]) { $names["$($v.CertificateTemplate)"] } else { $v.CertificateTemplate }); From = $v.NotBefore; Serial = $v.SerialNumber; Id = $v.'Request.RequestID'
    }
})
$list | Export-Csv $File -NoTypeInformation -Encoding UTF8
$first = @($list | Where-Object { $_.Look -and $_.SignsIn } | Group-Object Asked | Sort-Object Count | ForEach-Object { $_.Group | Sort-Object From -Descending })      # whoever asked for only a few comes first
$first | Select-Object -First 50 | Format-Table From, Asked, NameOnIt, Template, Serial -AutoSize -Wrap
if ($first.Count -gt 50) { "... and $($first.Count - 50) more in the file. Who asked for them:"; $first | Group-Object Asked, Template | Sort-Object Count | Select-Object -First 20 | Format-Table Count, Name -AutoSize }
"$($list.Count) certificates in $Days days, all in $File. $($first.Count) can sign somebody in and carry another name than the one who asked."
if ($bad) { "NOT READ, so look at these requests by hand in the Certification Authority console: $($bad -join ', ')" }
}
