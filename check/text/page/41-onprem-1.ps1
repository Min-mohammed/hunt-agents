$me = $env:COMPUTERNAME
Move-ADDirectoryServerOperationMasterRole $me PDCEmulator -Server $me -Force -Confirm:$false
(Get-ADDomain -Server $me).PDCEmulator
