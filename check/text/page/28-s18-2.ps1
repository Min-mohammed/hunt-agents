fsutil usn readjournal C: csv > .\usn.csv
$pages = @(Select-String -Path .\usn.csv -Pattern '\.(asp|aspx|ascx|asax|ashx|asmx|svc|cshtml|cer|asa|php\d?|phtml|jspx?)"|"web\.config"' | ForEach-Object { $_.Line })
Set-Content .\usn-pages.csv $pages -Encoding UTF8
"$($pages.Count) lines name a page. The whole list is in usn-pages.csv, with the newest at the end:"; $pages | Select-Object -Last 100
