Get-ADComputer -LDAPFilter '(mS-DS-CreatorSID=*)' -Properties mS-DS-CreatorSID, whenCreated | Sort-Object whenCreated -Descending |
    Select-Object Name, Enabled, whenCreated, @{ n = 'MadeBy'; e = { $by = $_.'mS-DS-CreatorSID'; try { $by.Translate([Security.Principal.NTAccount]).Value } catch { "$by" } } }
# Switch one off: Disable-ADAccount -Identity '<name>$'
