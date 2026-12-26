fsutil usn readjournal C: csv > .\usn.csv
Select-String -Path .\usn.csv -Pattern '\.(asp|aspx|ascx|asax|ashx|asmx|svc|cshtml|cer|asa|php\d?|phtml|jspx?)"|"web\.config"' | ForEach-Object { $_.Line } | Set-Content .\usn-pages.csv -Encoding UTF8
Get-Content .\usn-pages.csv -Tail 100      # the newest are at the end. The file has all of them
