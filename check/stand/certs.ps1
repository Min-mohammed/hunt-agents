param($Script)
# The certificate list with four rows: a good one, one that is damaged, one without a certificate, and another good one with somebody else's name
$ErrorActionPreference = 'Stop'
Set-Location (New-Item -ItemType Directory ("/tmp/certs-" + [guid]::NewGuid())).FullName
function New-Cert($Name) { $k = [Security.Cryptography.RSA]::Create(2048); $r = [Security.Cryptography.X509Certificates.CertificateRequest]::new("CN=$Name", $k, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1); $c = $r.CreateSelfSigned((Get-Date).AddDays(-1), (Get-Date).AddDays(30)); ([Convert]::ToBase64String($c.RawData) -replace '(.{64})', "`$1`r`n") + "`r`n" }
$global:data = @(
    @{ Id = 1; Who = 'CORP\anna'; Raw = New-Cert 'anna' }, @{ Id = 2; Who = 'CORP\ben'; Raw = 'this is not base64!' }, @{ Id = 3; Who = 'CORP\cleo'; Raw = $null },
    @{ Id = 4; Who = 'CORP\dirk'; Raw = [Convert]::ToBase64String([byte[]] (1..50)) }, @{ Id = 5; Who = 'CORP\eve'; Raw = New-Cert 'Administrator' })
function global:New-Object {
    param([Parameter(Position = 0)] $TypeName, [Parameter(Position = 1)] $ArgumentList, $ComObject)
    if ($ComObject -eq 'CertificateAuthority.Config') { return [pscustomobject]@{} | Add-Member ScriptMethod GetConfig { 'lab\ca' } -PassThru }
    if ($ComObject) {
        $v = [pscustomobject]@{}
        foreach ($m in 'OpenConnection', 'SetResultColumnCount', 'SetResultColumn', 'SetRestriction') { $v | Add-Member ScriptMethod $m { } }
        $v | Add-Member ScriptMethod GetColumnIndex { 1 }
        $v | Add-Member ScriptMethod OpenView {
            $r = [pscustomobject]@{ At = -1 }
            $r | Add-Member ScriptMethod Next { $this.At++; if ($this.At -ge $global:data.Count) { -1 } else { $this.At } }
            $r | Add-Member ScriptMethod EnumCertViewColumn { $d = $global:data[$this.At]; $c = [pscustomobject]@{ At = -1; Row = @($d.Id, $d.Who, 'User', (Get-Date), "0$($d.Id)", $d.Raw) }; $c | Add-Member ScriptMethod Next { $this.At++; if ($this.At -ge 6) { -1 } else { $this.At } }; $c | Add-Member ScriptMethod GetValue { $this.Row[$this.At] }; $c }
            $r }
        return $v
    }
    if ($null -ne $ArgumentList) { Microsoft.PowerShell.Utility\New-Object -TypeName $TypeName -ArgumentList $ArgumentList } else { Microsoft.PowerShell.Utility\New-Object -TypeName $TypeName }
}
$t = (Get-Content $Script -Raw) -replace '(?m)^if \(\$PSVersionTable.*$', '' -replace '(?m)^if \(-not \(\[Security.*$', ''
try { & ([scriptblock]::Create($t)) | Out-String -Width 200 } catch { "THREW: $($_.Exception.Message) $($_.InvocationInfo.PositionMessage)" }
"in the file: " + ((Import-Csv ./certificates.csv | ForEach-Object { "$($_.Id) $($_.Asked) $($_.Look)" }) -join ' | ')
