import json, logging, os, pathlib, re, socket, subprocess, time
import boto3, pytest, requests
import aws_sim

ROOT = pathlib.Path(__file__).resolve().parents[2]
ACCOUNT = "123456789012"
ALLOW_ALL = {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Action": "*", "Resource": "*"}]}
logging.getLogger("werkzeug").setLevel(logging.ERROR)
server = aws_sim.serve()
URL = f"http://127.0.0.1:{server.server_port}"
# S3's account settings live at a name that starts with the account number. /etc/hosts needs a line for it
socket.gethostbyname(f"{ACCOUNT}.localhost")


def fill(name, settings, values):
    text = (ROOT / "shell" / f"{name}.sh").read_text()
    for k, v in settings.items():
        text, n = re.subn(rf"(?m)^{k}=('[^'\n]*'|\S*)", lambda _: f"{k}='{v}'", text, count=1)
        assert n, f"{name} has no setting {k}"
    return re.sub(r"\{\{(\w+)\}\}", lambda m: values.get(m[1], m[0]), text)


class Out:
    def __init__(self, p):
        self.code, self.text = p.returncode, p.stdout + p.stderr

    def __contains__(self, s):
        return s in self.text

    def __repr__(self):
        return f"[exit {self.code}]\n{self.text}"


def paste(text, cwd, env):
    import pty, threading
    master, slave = pty.openpty()
    p = subprocess.Popen(["bash", "--norc", "-i"], stdin=slave, stdout=slave, stderr=slave, cwd=cwd, env=env, close_fds=True, start_new_session=True)
    os.close(slave)
    got = []
    def read():
        try:
            while True:
                got.append(os.read(master, 65536).decode(errors="replace"))
        except OSError:
            pass
    threading.Thread(target=read, daemon=True).start()
    for line in text.splitlines(True):
        os.write(master, line.encode())
    os.write(master, b"\necho still-$((40+2))-here\nexit\n")
    p.wait(170)
    time.sleep(0.2)
    return "".join(got).replace("\r", "")


class Cloud:
    def __init__(self, tmp):
        self.dir = tmp
        self.values = {"AWS_ACCOUNT": ACCOUNT, "AWS_REGION": "us-east-1"}
        self.region = "us-east-1"
        # the administrator who responds. It comes from outside, so it isn't one of the things a script may touch
        self.key, self.secret = "test", "test"
        self.iam = self.client("iam")
        self.iam.create_user(UserName="ir-admin")
        self.iam.put_user_policy(UserName="ir-admin", PolicyName="admin", PolicyDocument=json.dumps(ALLOW_ALL))
        k = self.iam.create_access_key(UserName="ir-admin")["AccessKey"]
        self.key, self.secret, self.token = k["AccessKeyId"], k["SecretAccessKey"], None
        self.iam = self.client("iam")

    def client(self, name, region=None, creds=None):
        k, s, t = creds or (self.key, self.secret, getattr(self, "token", None))
        return boto3.client(name, endpoint_url=URL.replace("127.0.0.1", "localhost") if name == "s3control" else URL, region_name=region or self.region, aws_access_key_id=k, aws_secret_access_key=s, aws_session_token=t)

    def env(self):
        e = {"PATH": os.environ["PATH"], "HOME": str(self.dir), "AWS_ENDPOINT_URL": URL, "AWS_REGION": self.region, "AWS_ACCESS_KEY_ID": self.key, "AWS_SECRET_ACCESS_KEY": self.secret, "NO_PROXY": "*", "AWS_PAGER": "", "AWS_ENDPOINT_URL_S3_CONTROL": URL.replace("127.0.0.1", "localhost"), "AWS_MAX_ATTEMPTS": "1", "TERM": "dumb"}
        if self.token:
            e["AWS_SESSION_TOKEN"] = self.token
        return e

    def run(self, name, **settings):
        """Runs a script the way the page tells people to, and says what it changed in .changed"""
        del aws_sim.CALLS[:]
        p = subprocess.run(["bash", "-c", fill(name, settings, self.values)], cwd=self.dir, env=self.env(), capture_output=True, text=True, timeout=170)
        out = Out(p)
        out.changed = aws_sim.changes()
        out.calls = list(aws_sim.CALLS)
        return out

    def paste(self, name, **settings):
        """The same, but pasted into an open terminal, as in AWS CloudShell"""
        return paste(fill(name, settings, self.values), self.dir, self.env())

    def user(self, name, policy=ALLOW_ALL):
        self.iam.create_user(UserName=name)
        self.iam.put_user_policy(UserName=name, PolicyName="work", PolicyDocument=json.dumps(policy))
        return self.iam.create_access_key(UserName=name)["AccessKey"]

    def role(self, name, policy=ALLOW_ALL, path="/", trust="ec2.amazonaws.com"):
        who = {"Service": trust} if trust.endswith("amazonaws.com") else {"AWS": trust}
        self.iam.create_role(RoleName=name, Path=path, AssumeRolePolicyDocument=json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": who, "Action": "sts:AssumeRole"}]}))
        self.iam.put_role_policy(RoleName=name, PolicyName="work", PolicyDocument=json.dumps(policy))
        return f"arn:aws:iam::{ACCOUNT}:role{path}{name}"

    # ---- what the attacker can still do, worked out by a policy engine that isn't moto and isn't the script
    def can(self, action="s3:ListAllMyBuckets", resource="*", user=None, key=None, role=None, issued=None, scps=None, resource_policy=None, context=None):
        doc = lambda d: d if isinstance(d, dict) else json.loads(d)
        ctx = {"aws:CurrentTime": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), **(context or {})}
        if user:
            if key and {k["AccessKeyId"]: k["Status"] for k in self.iam.list_access_keys(UserName=user)["AccessKeyMetadata"]}.get(key) != "Active":
                return "key refused"
            who = arn = f"arn:aws:iam::{ACCOUNT}:user/{user}"
            pol = [doc(self.iam.get_user_policy(UserName=user, PolicyName=n)["PolicyDocument"]) for n in self.iam.list_user_policies(UserName=user)["PolicyNames"]]
        else:
            r = self.iam.get_role(RoleName=role)["Role"]
            arn = r["Arn"]
            who = f"arn:aws:sts::{ACCOUNT}:assumed-role/{role}/session"
            pol = [doc(self.iam.get_role_policy(RoleName=role, PolicyName=n)["PolicyDocument"]) for n in self.iam.list_role_policies(RoleName=role)["PolicyNames"]]
            ctx["aws:TokenIssueTime"] = issued
        ctx["aws:PrincipalArn"] = arn
        s = {"request": {"principal": who, "action": action, "resource": {"resource": resource, "accountId": ACCOUNT}, "contextVariables": ctx},
             "identityPolicies": [{"name": str(i), "policy": p} for i, p in enumerate(pol)],
             "serviceControlPolicies": [{"orgIdentifier": f"ou-{i}", "policies": [{"name": "Full", "policy": ALLOW_ALL}, {"name": "x", "policy": p}]} for i, p in enumerate(scps or [])],
             "resourceControlPolicies": []}
        if resource_policy:
            s["resourcePolicy"] = resource_policy
        r = subprocess.run(["node", str(ROOT / "tests/cloud/can.mjs")], input=json.dumps([s]), capture_output=True, text=True, env={**os.environ, "IAM_SIMULATE": os.environ.get("IAM_SIMULATE", "/home/claude/tools")})
        assert r.returncode == 0, r.stderr
        res = json.loads(r.stdout)[0]
        assert isinstance(res, str), res
        return res


@pytest.fixture
def aws(tmp_path):
    requests.post(URL + "/moto-api/reset")
    for x in (aws_sim.CALLS, aws_sim.EVENTS):
        del x[:]
    for x in (aws_sim.SPECIFIC, aws_sim.SHARING, aws_sim.DEFAULTS, aws_sim.FAIL, aws_sim.LAG):
        x.clear()
    return Cloud(tmp_path)
