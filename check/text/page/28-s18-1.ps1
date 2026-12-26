$since = [datetime]'2026-12-01'
$roots = @('C:\inetpub') + (Get-Item 'C:\Windows\Microsoft.NET\Framework*\v*\Temporary ASP.NET Files').FullName      # add your own web folders
Get-ChildItem -Path $roots -Recurse -File -Force -ErrorAction SilentlyContinue |
    Where-Object { $_.Extension -match '^\.(asp|aspx|ascx|asax|ashx|asmx|svc|cshtml|cer|asa|php\d?|phtml|jspx?|dll|config|compiled)$' -and
        ($_.CreationTime -gt $since -or $_.LastWriteTime -gt $since) } |
    Select-Object FullName, Length, CreationTime, LastWriteTime, @{ n = 'SHA256'; e = { (Get-FileHash -LiteralPath $_.FullName).Hash } } |
    Export-Csv '.\web-scripts.csv' -NoTypeInformation -Encoding UTF8
# The web server follows links, but this search doesn't. So look at the place that each one leads to
Get-ChildItem -Path $roots -Recurse -Force -Attributes ReparsePoint -ErrorAction SilentlyContinue |
    Where-Object { $_.LinkType -in 'Junction', 'SymbolicLink' } | Select-Object FullName, @{ n = 'LeadsTo'; e = { "$($_.Target)" } }
