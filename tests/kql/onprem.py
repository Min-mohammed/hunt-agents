#!/usr/bin/env python3
"""Planted attacks and normal rows for the hunts on on-premises and other attacks.
Build the engine first, outside the repository: dotnet build tests/kql/kql.csproj -o <folder>
Then: python3 tests/kql/onprem.py <folder>/kql.dll [hunt ...]"""
import json, os, re, subprocess, sys, tempfile
HERE=os.path.dirname(os.path.abspath(__file__)); SITE=os.path.dirname(os.path.dirname(HERE)); TMP=tempfile.mkdtemp(); Q={}
for b in re.split(r'(?m)^### ', open(SITE+'/data/queries_onprem.txt').read())[1:]:
    h,body=b.split('\n',1); Q[h.split('|')[0].strip()]=body.strip()
def text(i,engine=True):
    t='let hunt_window_start = datetime(2026-12-20T00:00:00Z);\nlet hunt_window_end = datetime(2026-12-21T00:00:00Z);\n'+Q[i]
    if not engine: return t
    t=re.sub(r'column_ifexists\("(\w+)", ""\)',r'\1',t)   # this engine doesn't know the function
    for n,l in re.findall(r'let (\w+) = dynamic\(\[(.*?)\]\);',t,re.S): t=re.sub(r'(has_any|in~|in) \(%s\)'%n,lambda m:f'{m[1]} ({l})',t)
    return t
T=lambda s:f'2026-12-20T{s}Z' if len(s)==8 else s
def ev(**d): return '<EventData xmlns="x">\r\n'+''.join(f'  <Data Name="{k}">{v}</Data>\r\n' for k,v in d.items())+'</EventData>'
R={}
def add(tab,t,col='TimeGenerated',**k): R.setdefault(tab,[]).append({col:T(t),**k})
def se(t,id,pc='DC1.corp.com',**k): add('SecurityEvent',t,EventID=id,Computer=pc,**k)
def tgs(t,u,ip,svc,st='0x0',c='0x12',**k): se(t,4769,TargetUserName=u+'@CORP.COM',IpAddress='::ffff:'+ip,Status=st,ServiceName=svc,EventData=ev(TicketEncryptionType=c),**k)
def tgsx(t,u,ip,svc): se(t,4769,EventData=ev(TargetUserName=u+'@CORP.COM',ServiceName=svc,IpAddress='::ffff:'+ip,Status='0x0',TicketEncryptionType='0x17'))
for n in range(6): tgs(f'10:00:0{n}','Mallory','10.0.0.66',f'svc_{n}')
for n in range(5): tgsx(f'11:00:0{n}','oscar','10.0.0.67',f'svc_{n}')
for n in range(9): tgs(f'10:00:1{n}','user1','10.0.0.5',f'FS{n}$')              # normal machines
for n in range(6): tgs(f'10:00:2{n}','typo','10.0.0.6',f'svc_{n}',st='0x1b')     # refused
for n in range(4): tgs(f'10:00:3{n}','user2','10.0.0.7',f'svc_{n}')              # few
for n in range(7): tgs(f'10:00:4{n}','WKS1$','10.0.0.8',f'svc_{n}')              # a machine
for n in range(6): tgs(f'2026-12-18T10:00:0{n}Z','old','10.0.0.9',f'svc_{n}')    # outside the window
se('10:05:00',4768,EventData=ev(TargetUserName='r.patel',PreAuthType='0',TicketEncryptionType='0x17',Status='0x0',IpAddress='::ffff:10.0.0.66',ServiceName='krbtgt'))
se('10:05:01',4768,EventData=ev(TargetUserName='user1',PreAuthType='2',TicketEncryptionType='0x12',Status='0x0',IpAddress='::ffff:10.0.0.5',ServiceName='krbtgt'))
# delegation
D='msDS-AllowedToActOnBehalfOfOtherIdentity'
se('12:00:00',4741,SubjectUserName='mallory',TargetUserName='EVILPC$'); se('12:00:01',4741,SubjectUserName='SCCM01$',TargetUserName='NEWPC$')
se('12:01:00',5136,SubjectUserName='mallory',EventData=ev(ObjectDN='CN=FS1,DC=corp',ObjectClass='computer',AttributeLDAPDisplayName=D))
se('12:02:00',5136,EventData=ev(SubjectUserName='mallory',ObjectDN='CN=admin,DC=corp',ObjectClass='user',AttributeLDAPDisplayName='msDS-KeyCredentialLink'))
se('12:02:01',5136,SubjectUserName='MSOL_abc',EventData=ev(ObjectDN='CN=u,DC=corp',ObjectClass='user',AttributeLDAPDisplayName='msDS-KeyCredentialLink'))
se('12:03:00',5136,SubjectUserName='mallory',EventData=ev(ObjectDN='CN=target,DC=corp',ObjectClass='user',AttributeLDAPDisplayName='servicePrincipalName'))
se('12:03:01',5136,SubjectUserName='WKS1$',EventData=ev(ObjectDN='CN=WKS1,DC=corp',ObjectClass='computer',AttributeLDAPDisplayName='servicePrincipalName'))
se('12:03:02',5136,SubjectUserName='help',EventData=ev(ObjectDN='CN=u,DC=corp',ObjectClass='user',AttributeLDAPDisplayName='description'))
# shares
def sh(t,pc,u,s,ip='10.0.0.66'): se(t,5140,pc=pc,SubjectUserName=u,ShareName='\\\\*\\'+s,IpAddress=ip)
for n in range(5): sh(f'13:00:0{n}',f'FS{n}','mallory','Finance')
for n in range(3): sh(f'13:01:0{n}',f'FS{n}','EVIL$','C$','10.0.0.67')
for n in range(9): sh(f'13:02:0{n}',f'DC{n}','user1','SYSVOL','10.0.0.5')
for n in range(9): sh(f'13:03:0{n}',f'FS{n}','WKS1$','Apps','10.0.0.8')
for n in range(4): sh(f'13:04:0{n}',f'FS{n}','user2','Home','10.0.0.7')
for n in range(6): sh(f'13:05:0{n}',f'FS{n}','local','Data','::1')
# LDAP
def q(t,u,s,a='LDAP query',**k): add('IdentityQueryEvents',t,'Timestamp',ActionType=a,AccountName=u,AccountDomain='CORP',DeviceName='ws',IPAddress='10.0.0.66',Query=s,**k)
q('10:00:00','mallory','(&(samAccountType=805306368)(servicePrincipalName=*)(!samAccountName=krbtgt))')
q('10:00:01','mallory','(&(objectClass=user)(userAccountControl:1.2.840.113556.1.4.803:=4194304))')
q('10:00:02','mallory','(objectClass=pKICertificateTemplate)'); q('10:00:03','eve','(msDS-AllowedToActOnBehalfOfOtherIdentity=*)')
q('10:00:04','oscar','(&(objectClass=computer)(ms-Mcs-AdmPwd=*))'); q('10:00:05','trent','(objectClass=computer)',AdditionalFields={'Attributes':'name,msLAPS-Password'})
q('10:00:06','app','(samAccountName=user1)'); q('10:00:07','inv','(&(objectCategory=computer)(servicePrincipalName=*))'); q('10:00:08','dns','servicePrincipalName=*',a='DNS query')
# directory changes in Defender
def di(t,a,**k): add('IdentityDirectoryEvents',t,'Timestamp',ActionType=a,**k)
di('12:00:00','Account Constrained Delegation State Changed',TargetDeviceName='FS1',AccountUpn='mallory@corp.com'); di('12:00:01','Account Delegation Changed',TargetDeviceName='FS2',AdditionalFields={'ACTOR.ACCOUNT':'mallory'})
di('12:00:02','Computer Account Created',TargetDeviceName='EVILPC',AccountName='mallory'); di('12:00:03','Computer Account Created',TargetDeviceName='N',AccountName='SCCM01$'); di('12:00:04','Account Password changed',TargetDeviceName='X',AccountName='user1')
# processes
def p(t,d,f,c,i='explorer.exe',u='user'): add('DeviceProcessEvents',t,'Timestamp',DeviceName=d,FileName=f,ProcessCommandLine=c,InitiatingProcessFileName=i,AccountName=u)
p('14:00:00','ws1','reg.exe',r'reg save HKLM\SAM C:\Temp\s.hiv'); p('14:00:01','ws1','robocopy.exe',r'robocopy \\fs01\Treasury C:\Temp\treasury /E'); p('14:00:02','ws1','cmdkey.exe','cmdkey /list')
p('14:00:03','dc1','ntdsutil.exe','ntdsutil "ac i ntds" "ifm" "create full c:\\x" q q'); p('14:00:04','ws2','rundll32.exe',r'rundll32 C:\windows\System32\comsvcs.dll, MiniDump 600 C:\x.dmp full')
p('14:00:05','ws3','reg.exe',r'reg query HKLM\SOFTWARE'); p('14:00:06','ws3','robocopy.exe',r'robocopy D:\data \\bk\data'); p('14:00:07','ws3','cmdkey.exe','cmdkey /add:x'); p('14:00:08','ws3','rundll32.exe','rundll32 shell32.dll,Control_RunDLL')
p('15:00:00','help','sh','sh -c id','ruby','zammad'); p('15:00:01','help','chmod','chmod u+s /tmp/bash','bash','root'); p('15:00:02','help','systemctl','systemctl enable zzr','bash','root')
p('15:00:03','help2','dash','dash -c id','java','jira'); p('15:00:04','help2','chmod','chmod 4755 /var/tmp/x','bash','root')
p('15:00:05','ok1','sh','sh -c convert a','ruby','app'); p('15:00:06','ok1','chmod','chmod 644 /srv/a','bash','app'); p('15:00:07','ok2','crontab','crontab -l','bash','a'); p('15:00:08','ok2','chmod','chmod 0755 /srv/a','bash','a'); p('15:00:09','ok2','sh','sh -c x','node','a')
# GitHub
def g(t,a,who,repo='o/r',**k): add('GitHubAuditLogsV2_CL',t,Action=a,Actor=who,Repo=repo,ActorIp='198.51.100.9',**k)
g('16:00:00','repo.register_self_hosted_runner','mallory',RunnerName='sink-1'); g('16:00:01','workflows.created_workflow_run','mallory')
for n in range(20): g('16:01:%02d'%n,'git.clone','oscar',f'o/r{n}')
for n in range(30): g('16:02:%02d'%n,'workflows.created_workflow_run','dev')
# a new workflow that gets secrets, and the nightly one that always gets them
W='o/r/.github/workflows/%s@refs/heads/main'
for t,w,f in (('16:04:00','pusher','dump.yml'),('16:04:01','nightly','ci.yml'),('2026-12-10T16:04:01Z','nightly','ci.yml')): g(t,'workflows.prepared_workflow_job',w,JobWorkflowRef=W%f,SecretsPassed='["NPM_TOKEN"]')
for n in range(9): g('16:03:%02d'%n,'git.clone','dev2',f'o/r{n}')
# Okta
def o(t,a,who,ip='203.0.113.5'): add('OktaSystemLogs',t,EventOriginalType=a,ActorUsername=who,SrcIpAddr=ip,HttpUserAgent='python-requests/2.32',SecurityContextAsOrg='host')
for n,a in enumerate(['user.lifecycle.create','user.mfa.factor.reset_all','app.oauth2.client.read_client_secret']): o(f'17:00:0{n}',a,'tok')
for n in range(5): o(f'17:10:0{n}','app.generic.unauth_app_access_attempt','eve')
for n in range(3): o(f'17:12:0{n}','app.oauth2.client.read_client_secret','rdr')
for n in range(40): o(f'17:20:{n:02d}','user.lifecycle.create','hr'); o(f'17:21:{n:02d}','application.user_membership.add','hr')
o('2026-12-10T17:20:00Z','user.lifecycle.create','hr'); o('17:23:00','user.lifecycle.create','maker'); o('17:24:00','user.account.reset_password','taker'); o('17:24:01','user.mfa.factor.reset_all','taker'); o('17:25:00','user.account.reset_password','helpdesk')
for n in range(9): o(f'17:22:0{n}','user.session.start','user1')
# hypervisors
def y(t,c,m): add('Syslog',t,Computer=c,SyslogMessage=m)
y('18:00:00','esx1','SSH session was opened for \'root@10.0.0.66\'.'); y('18:00:01','esx1','vobd[262381]:  [UserLevelCorrelator] 621288555us: [vob.user.ssh.enabled] SSH access has been enabled'); y('18:00:02','esx1','esxcli system settings kernel set -s execInstalledOnly -v FALSE')
y('18:00:03','vc1','VmReconfiguredEvent DC1 added /vmfs/volumes/x/DC1.vmdk')
for n in range(6): y(f'18:05:0{n}','esx1',f'[shell] vim-cmd vmsvc/power.off {n}')
for n in range(2): y(f'18:06:0{n}','esx2','vim.event.VmPoweredOffEvent vm')
y('18:07:00','esx2','VmReconfiguredEvent web1 memory changed'); y('18:07:01','esx2','Accepted password for user')
schemas=json.load(open(HERE+'/schemas.json'))
# columns that Microsoft's connector makes (Azure-Sentinel, GitHubAuditLogs_Table.json) and its table reference leaves out
schemas['GitHubAuditLogsV2_CL']+=', SecretsPassed:string, JobWorkflowRef:string'
# expected: the column that names who, and who must be there
WANT={'onprem-roast':[('Account',{'mallory','oscar',''})],'x-onprem-roast':[('AccountName',{'mallory','eve'})],'x-onprem-laps':[('AccountName',{'oscar','trent'})],
'onprem-delegation':[('Target',{'EVILPC$','CN=FS1,DC=corp','CN=admin,DC=corp','CN=target,DC=corp'})],'x-onprem-delegation':[('Target',{'FS1','FS2','EVILPC'}),('Actor',{'mallory@corp.com','mallory'})],
'onprem-shares':[('SubjectUserName',{'mallory','EVIL$'})],'x-onprem-collect':[('DeviceName',{'ws1','ws2','dc1'})],'x-onprem-app':[('DeviceName',{'help','help2'})],
'other-github':[('Actor',{'mallory','oscar','pusher'})],'other-okta':[('Who',{'tok','eve','rdr','maker','taker'})],
'other-esxi':[('What',{'SSH session opened','SSH switched on','protection against foreign programs switched off','disk attached or removed','machine switched off by command'}),('Computer',{'esx1','vc1'})]}
only=sys.argv[2:] or list(Q); assert set(Q)==set(WANT)
run={'schemas':schemas,'rows':R,'queries':{**{i:text(i) for i in only},**{i+'#raw':text(i,False) for i in only}}}
json.dump(run,open(TMP+'/run.json','w'))
r=subprocess.run(['dotnet',sys.argv[1],TMP+'/run.json'],capture_output=True,text=True)
if r.stderr: print(r.stderr[:1500])
try: out=json.loads(r.stdout); print('problems',out['problems']); out=out['results']
except Exception: print(r.stdout[:2500]); sys.exit(1)
bad=0
for i in only:
    a,b=out.get(i),out.get(i+'#raw'); rows=a if isinstance(a,list) else (a or {}).get('rows'); msg=[]
    if rows is None: msg.append(str(a)[:600])
    else:
        for c,w in WANT[i]:
            got={x.get(c) or '' for x in rows}
            if got!=w: msg.append(f'{c}: missing {w-got}, extra {got-w}')
    p=(a or {}).get('parser',[])+(b or {}).get('parser',[])
    if p or (a or {}).get('error'): msg.append(str(p)[:500]+str((a or {}).get('error'))[:500])
    print('ok  ' if not msg else 'FAIL',i,len(rows or []),*msg,sep=' | '); bad+=bool(msg)
sys.exit(bad>0)
