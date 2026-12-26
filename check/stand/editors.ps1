param($Script)
# Who may change policies: one policy and one department are hidden from the reader. The rest has to be listed all the same
$ErrorActionPreference = 'Stop'
$root = "/tmp/editors-" + [guid]::NewGuid(); foreach ($g in '{A}', '{B}') { [void] (New-Item -ItemType Directory "$root/corp.test/Policies/$g/Machine" -Force) }; Set-Location $root
class Rule { $AccessControlType = 'Allow'; $PropagationFlags = 'None'; $ActiveDirectoryRights; $FileSystemRights = 0; $IdentityReference; $ObjectType = '00000000-0000-0000-0000-000000000000'; $InheritedObjectType = '00000000-0000-0000-0000-000000000000'; Rule($Who, $Rights) { $this.IdentityReference = [pscustomobject]@{ Value = $Who }; $this.ActiveDirectoryRights = $Rights } }
function global:New-Sd($Rules) { $o = [pscustomobject]@{ Rules = $Rules }; $o | Add-Member ScriptMethod GetOwner { [pscustomobject]@{ Value = 'S-1-5-18' } }; $o | Add-Member ScriptMethod GetAccessRules { $this.Rules }; $o }
$global:policy = @([pscustomobject]@{ Name = '{A}'; displayName = 'Good'; nTSecurityDescriptor = New-Sd @([Rule]::new('S-1-5-21-1-2-3-1105', 0x20)) }, [pscustomobject]@{ Name = '{B}'; displayName = 'Closed'; nTSecurityDescriptor = $null })
$global:place = @([pscustomobject]@{ DistinguishedName = 'OU=First,DC=corp,DC=test'; nTSecurityDescriptor = New-Sd @([Rule]::new('S-1-5-21-1-2-3-1106', 0x20)) }, [pscustomobject]@{ DistinguishedName = 'OU=Hidden,DC=corp,DC=test'; nTSecurityDescriptor = $null }, [pscustomobject]@{ DistinguishedName = 'OU=Last,DC=corp,DC=test'; nTSecurityDescriptor = New-Sd @([Rule]::new('S-1-5-21-1-2-3-1107', 0x40000)) })
function global:Import-Module { }
function global:Get-Service { }
function global:Get-SmbShare { [pscustomobject]@{ Path = $global:sysvol } }; $global:sysvol = $root
function global:Get-ADDomain { [pscustomobject]@{ PDCEmulator = 'dc1'; DistinguishedName = 'DC=corp,DC=test'; DNSRoot = 'corp.test' } }
function global:Get-ADRootDSE { param($Server) [pscustomobject]@{ configurationNamingContext = 'CN=Configuration,DC=corp,DC=test' } }
function global:Get-ADObject { param($SearchBase, $SearchScope, $Server, $LDAPFilter, $Properties)
    if ($LDAPFilter -eq '(!(objectClass=top))') { return }
    if ($LDAPFilter -like '*groupPolicyContainer*') { return $global:policy }
    if ($LDAPFilter -like '*organizationalUnit*') { return $global:place }
    if ($LDAPFilter -like '*objectSid*') { return [pscustomobject]@{ ObjectClass = 'user' } } }
function global:Get-Acl { param($LiteralPath) New-Sd @() }
$t = (Get-Content $Script -Raw) -replace '(?m)^if \(\$PSVersionTable.*$', ''
try { & ([scriptblock]::Create($t)) | Out-String -Width 200 -Stream | Where-Object { $_.Trim() } } catch { "THREW: $($_.Exception.Message)" }
