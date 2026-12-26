$sid = (Get-ADDomain).DomainSID.Value
Get-ADObject -LDAPFilter '(objectClass=foreignSecurityPrincipal)' -Properties memberOf |
    Where-Object { $_.Name -like 'S-1-5-21-*' -and $_.Name -notlike "$sid-*" -and $_.memberOf } |
    ForEach-Object {
        $name = try { (New-Object Security.Principal.SecurityIdentifier $_.Name).Translate([Security.Principal.NTAccount]).Value } catch { $_.Name }
        [pscustomobject]@{ Account = $name; Groups = ($_.memberOf | ForEach-Object { ($_ -split '(?<!\\),')[0].Substring(3) }) -join ', '; Path = $_.DistinguishedName }
    } | Format-Table -AutoSize -Wrap
