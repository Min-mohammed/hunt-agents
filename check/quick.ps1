# One question, in a short run of its own
param([Parameter(Mandatory)] [string] $Root)
& "$Root\far.ps1" -Root $Root
exit $LASTEXITCODE
