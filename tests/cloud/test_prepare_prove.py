"""The copies of the settings on the prepare pages, and the loops that try an old credential again on the prove pages."""
import json, os, pathlib, re, subprocess, threading, time
import pytest, requests
import aws_sim, gcp_sim
from conftest import Out, ROOT, URL, fill
from gcp_env import gcp, URL as GURL
P = gcp_sim.PROJECT


def folder(cloud):
    (d,) = [x for x in pathlib.Path(cloud.dir).iterdir() if re.match(r"(aws|gcp)-state-", x.name)]
    assert d.stat().st_mode & 0o77 == 0 and all(f.stat().st_mode & 0o77 == 0 for f in d.iterdir()), "others can read it"
    assert subprocess.run(["sha256sum", "-c", "hashes.txt"], cwd=d, capture_output=True).returncode == 0
    return {f.stem: json.loads(f.read_text()) for f in d.glob("*.json")}


# ---- the copy of an AWS account
def shop(aws):
    aws.user("deploy"); aws.role("web-role")
    s3 = aws.client("s3")
    s3.create_bucket(Bucket="open-site"); s3.create_bucket(Bucket="plain")
    s3.put_bucket_policy(Bucket="open-site", Policy=json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": "*", "Action": "s3:GetObject", "Resource": "arn:aws:s3:::open-site/*"}]}))
    aws.client("secretsmanager").create_secret(Name="db", SecretString="SECRET-VALUE")
    lam = aws.client("lambda", region="eu-west-1")
    lam.create_function(FunctionName="job", Role=f"arn:aws:iam::123456789012:role/web-role", Runtime="python3.12", Handler="a.b", Code={"ZipFile": zipped()}, Environment={"Variables": {"PASSWORD": "SECRET-VALUE"}})
    return s3


def zipped():
    import io, zipfile
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("a.py", "def b(e, c): pass")
    return b.getvalue()


def test_aws_state_is_complete_and_holds_no_secret(aws):
    shop(aws)
    out = aws.run("aws-save-state", REGIONS="us-east-1 eu-west-1")
    assert out.code == 0 and out.changed == [] and "2 users and 1 roles" in out and "NOT" not in out, out
    f = folder(aws)
    assert "deploy" in json.dumps(f["iam"]) and "web-role" in json.dumps(f["iam"])
    assert f["keys-deploy"]["AccessKeyMetadata"][0]["Status"] == "Active"
    assert "bucket-policy-open-site" in f and "bucket-policy-plain" not in f
    assert f["functions-eu-west-1"][0]["Name"] == "job" and f["secrets-us-east-1"]["SecretList"][0]["Name"] == "db"
    assert all(f"{k}-{r}" in f for k in ("instances", "security-groups", "network-acls", "snapshots", "key-pairs", "trails") for r in ("us-east-1", "eu-west-1"))
    assert "SECRET-VALUE" not in json.dumps(f)


def test_aws_state_holds_what_an_attacker_changes_quietly(aws):
    """A trail that was stopped, a password for an old user, a second factor, a Bedrock key, and open rights on a bucket"""
    s3 = shop(aws)
    ct = aws.client("cloudtrail", region="eu-west-1"); s3.create_bucket(Bucket="logs")
    ct.create_trail(Name="main", S3BucketName="logs", IsMultiRegionTrail=True); ct.start_logging(Name="main")
    aws_sim.SPECIFIC["ACCA1"] = {"UserName": "deploy", "ServiceSpecificCredentialId": "ACCA1", "ServiceName": "bedrock.amazonaws.com", "Status": "Active", "CreateDate": "2026-12-01T00:00:00Z"}
    def copy():
        out = aws.run("aws-save-state", REGIONS="us-east-1 eu-west-1")
        assert out.code == 0 and out.changed == [] and "NOT" not in out, out
        f = folder(aws)
        import shutil
        for d in pathlib.Path(aws.dir).glob("aws-state-*"): shutil.rmtree(d)
        return f
    before = copy()
    assert before["trail-status-eu-west-1-123456789012-main"]["IsLogging"] is True and len([n for n in before if n.startswith("trail-status-")]) == 1
    assert "password-deploy" not in before and before["mfa-deploy"]["MFADevices"] == [] and "account-public" not in before
    assert before["service-keys-deploy"]["ServiceSpecificCredentials"][0]["ServiceSpecificCredentialId"] == "ACCA1"
    ct.stop_logging(Name="main"); aws.iam.create_login_profile(UserName="deploy", Password="SECRET-value-1"); s3.put_bucket_acl(Bucket="plain", ACL="public-read")
    aws.client("s3control").put_public_access_block(AccountId="123456789012", PublicAccessBlockConfiguration={"BlockPublicAcls": True})
    after = copy()
    assert after["trail-status-eu-west-1-123456789012-main"]["IsLogging"] is False and after["password-deploy"]["LoginProfile"]["UserName"] == "deploy"
    assert "AllUsers" in json.dumps(after["bucket-acl-plain"]) and "AllUsers" not in json.dumps(before["bucket-acl-plain"])
    assert after["account-public"]["PublicAccessBlockConfiguration"]["BlockPublicAcls"] is True
    assert "SECRET-value" not in json.dumps(after)


def test_aws_state_says_what_it_could_not_read_of_a_user(aws):
    """Only 'has no password' may pass in silence"""
    aws.user("deploy")
    aws_sim.FAIL["GetLoginProfile"] = (403, "AccessDenied")
    out = aws.run("aws-save-state", REGIONS="us-east-1")
    assert out.code == 1 and "NOT READ: password-deploy" in out and "NOT COMPLETE" in out, out


def test_aws_state_two_trails_with_one_name_and_a_sign_of_progress(aws):
    """An organization's trail can have the name and the region of your own. Neither may overwrite the other"""
    b = aws.dir / "bin"; b.mkdir()
    users = json.dumps({"UserDetailList": [{"UserName": f"u{i}"} for i in range(51)], "RoleDetailList": []})
    trails = json.dumps({"trailList": [{"HomeRegion": "us-east-1", "TrailARN": f"arn:aws:cloudtrail:us-east-1:{a}:trail/main"} for a in ("123456789012", "999999999999")]})
    (b / "aws").write_text(f"""#!/bin/sh
case "$*" in
  *get-caller-identity*) echo 123456789012 ;;
  *get-account-authorization-details*) echo '{users}' ;;
  *describe-trails*) echo '{trails}' ;;
  *) echo '{{}}' ;;
esac
""")
    (b / "aws").chmod(0o755)
    env = aws.env
    aws.env = lambda: {**env(), "PATH": f"{b}:{os.environ['PATH']}"}
    out = aws.run("aws-save-state", REGIONS="us-east-1")
    f = folder(aws)
    assert out.code == 0 and "of 51 users" in out and "  50 of 51 users" in out, out
    assert {n for n in f if n.startswith("trail-status")} == {f"trail-status-us-east-1-{a}-main" for a in ("123456789012", "999999999999")}


def test_aws_state_says_what_it_could_not_read(aws):
    aws.user("ir-reader", {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Action": ["s3:*", "ec2:*", "cloudtrail:*", "lambda:*"], "Resource": "*"}]})
    k = aws.iam.create_access_key(UserName="ir-reader")["AccessKey"]
    aws.key, aws.secret = k["AccessKeyId"], k["SecretAccessKey"]
    requests.post(URL + "/moto-api/reset-auth", data="0")
    try:
        out = aws.run("aws-save-state", REGIONS="us-east-1")
    finally:
        requests.post(URL + "/moto-api/reset-auth", data="99999999")
    assert out.code == 1 and "NOT COMPLETE" in out and "secrets-us-east-1" in out and "iam" in out and "Copy the folder" not in out, out
    f = folder(aws)
    assert "iam" not in f and "instances-us-east-1" in f


def test_aws_state_stops_in_another_account(aws):
    out = aws.run("aws-save-state", ACCOUNT="999999999999")
    assert out.code == 1 and "STOPPED" in out and not list(pathlib.Path(aws.dir).glob("aws-state*")), out


# ---- trying an old AWS credential again
def replay(cloud, name, during, env=None, seconds=40, **settings):
    """Starts the loop, does something while it runs, and returns what it said"""
    p = subprocess.Popen(["bash", "-c", fill(name, settings, cloud.values)], cwd=cloud.dir, env={**cloud.env(), **(env or {})}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    said, seen = [], threading.Event()
    def read():
        for l in p.stdout:
            said.append(l)
            if "Now make the cut" in l: seen.set()
        seen.set()
    t = threading.Thread(target=read); t.start()
    assert seen.wait(seconds)
    during()
    p.wait(seconds); t.join()
    return Out(subprocess.CompletedProcess("", p.returncode, "".join(said), ""))


@pytest.fixture
def canary(aws):
    aws.role("web-role", trust="arn:aws:iam::123456789012:root")
    aws.values["AWS_ROLE"] = "web-role"
    c = aws.client("sts").assume_role(RoleArn="arn:aws:iam::123456789012:role/web-role", RoleSessionName="ir")
    (pathlib.Path(aws.dir) / "canary.json").write_text(json.dumps({"Credentials": c["Credentials"]}, default=str))
    aws.c = c["Credentials"]
    requests.post(URL + "/moto-api/reset-auth", data="0")
    yield aws
    requests.post(URL + "/moto-api/reset-auth", data="99999999")


def test_aws_replay_sees_the_cut(canary):
    cut = []
    out = replay(canary, "aws-replay", lambda: (time.sleep(3), cut.append(canary.run("aws-cut-role", RUN="yes", WHAT="all"))), EVERY="1", MINUTES="1", seconds=100)
    assert cut[0].code == 0, cut
    assert out.code == 0 and "STILL ALLOWED" in out and "  refused" in out and "Allowed for the last time at" in out, out
    assert canary.c["SecretAccessKey"] not in out.text


def test_aws_replay_reads_what_a_machine_hands_out(canary):
    (pathlib.Path(canary.dir) / "canary.json").write_text(json.dumps({"Code": "Success", "AccessKeyId": canary.c["AccessKeyId"], "SecretAccessKey": canary.c["SecretAccessKey"], "Token": canary.c["SessionToken"]}))
    out = replay(canary, "aws-replay", lambda: None, EVERY="1", MINUTES="0")
    assert out.code == 1 and "NOT PROVEN" in out, out


def test_aws_replay_does_not_take_an_old_refusal_for_a_proof(canary):
    canary.iam.delete_role_policy(RoleName="web-role", PolicyName="work")
    out = canary.run("aws-replay")
    assert out.code == 1 and "refused before" in out, out


@pytest.mark.parametrize("bad", ["sts get-caller-identity", "s3api delete-bucket --bucket x", "s3api list-buckets; id", "ec2 run-instances", "iam list-users $(id)", ""])
def test_aws_replay_only_reads(canary, bad):
    out = canary.run("aws-replay", TRY=bad)
    assert out.code == 1 and "STOPPED" in out and out.calls == [], out


@pytest.mark.parametrize("code,word", [("ExpiredToken", "expired"), ("AccessDenied", "refused"), ("Throttling", "Throttling"), ("403", "refused")])
def test_aws_replay_tells_refusals_apart(aws, code, word):
    """A stand-in for aws answers once with yes and then with one kind of error"""
    d = pathlib.Path(aws.dir); (d / "bin").mkdir()
    (d / "canary.json").write_text('{"AccessKeyId": "AKIAEXAMPLEEXAMPLE01", "SecretAccessKey": "x"}')
    (d / "bin" / "aws").write_text(f'#!/bin/bash\n[ -z "${{AWS_SESSION_TOKEN+x}}" ] || exit 9\nif [ -e {d}/once ]; then echo "An error occurred ({code}) when calling the operation: {"Forbidden" if code == "403" else "no"}" >&2; exit 254; fi\ntouch {d}/once\n')
    (d / "bin" / "aws").chmod(0o755)
    (d / "bin" / "date").write_text(f'#!/bin/bash\nif [ "$1" = +%s ]; then n=$(cat {d}/n 2>/dev/null || echo 0); echo $((n+20)) > {d}/n; echo $n; else exec /bin/date "$@"; fi\n')
    (d / "bin" / "date").chmod(0o755)
    out = replay(aws, "aws-replay", lambda: None, {"PATH": f"{d}/bin:" + os.environ["PATH"]}, EVERY="0", MINUTES="1")
    assert word in out, out
    assert out.code == (0 if code in ("AccessDenied", "403") else 1), out


# ---- the copy of an Azure tenant. A stand-in for az answers, because there is no simulated Azure
@pytest.mark.parametrize("case", ["ok", "no jq", "no subscription"])
def test_azure_state_does_not_call_an_empty_export_saved(tmp_path, case):
    import shutil
    text = (ROOT / "content" / "04-prepare.md").read_text()
    block = re.search(r'(?ms)^```azurecli [^\n]*title="Export roles, locks and network rules[^\n]*\n(.*?)^```$', text)[1]
    d = tmp_path / "bin"; d.mkdir()
    for tool in "bash date mkdir mv rm tee cat sha256sum".split() + ([] if case == "no jq" else ["jq"]):
        (d / tool).symlink_to(shutil.which(tool))
    subs = "[]" if case == "no subscription" else '[{"id": "s1", "state": "Enabled"}]'
    (d / "az").write_text(f"#!/bin/bash\ncase \"$1 $2\" in 'account list') echo '{subs}';; *) echo '[]';; esac\n"); (d / "az").chmod(0o755)
    r = subprocess.run([str(d / "bash"), "-c", block], cwd=tmp_path, env={"PATH": str(d)}, capture_output=True, text=True, timeout=60)
    last = r.stdout.strip().splitlines()[-1]
    (state,) = tmp_path.glob("ir-state-*")
    if case == "ok":
        assert last.startswith("Saved in ") and (state / "roles-s1.json").exists(), r
    else:
        assert last.startswith("NOT COMPLETE") and "no enabled subscription" in (state / "not-saved.txt").read_text(), r
    assert case != "no jq" or "jq" in r.stderr, r


# ---- the copy of a Google Cloud project
def test_gcp_state_is_complete(gcp):
    a = gcp.w.account("deployer", "roles/editor"); gcp.w.sa_key(a); gcp.w.vm("web")
    gcp_sim.new_bucket("open-site"); gcp_sim.secret("db", "ENABLED"); gcp_sim.api_key("maps")
    out = gcp.run("gcp-save-state")
    assert out.code == 0 and out.changed == [] and "NOT" not in out and "1 service accounts" in out, out
    f = folder(gcp)
    assert a in json.dumps(f["roles"]) and f[f"keys-{a}"] and f"roles-on-{a}" in f
    assert f["machines"][0]["name"] == "web" and "firewall" in f and f["bucket-roles-open-site"]["bindings"][0]["members"] == ["allUsers"]
    assert f["secrets"] and f["api-keys"] and f["log-exports"] and f["roles-from-above"]
    assert "AIza" not in json.dumps(f)


def test_gcp_state_says_what_it_could_not_read(gcp):
    gcp.w.fail["secretmanager.projects.secrets.list"] = (403, "PERMISSION_DENIED")
    out = gcp.run("gcp-save-state")
    assert out.code == 1 and "NOT COMPLETE" in out and "secrets" in out and "Copy the folder" not in out, out
    assert "roles" in folder(gcp)


def test_gcp_state_keeps_what_a_custom_role_may_do(gcp):
    out = gcp.run("gcp-save-state")
    assert out.code == 0 and folder(gcp)["own-role-helper"]["includedPermissions"] == ["storage.objects.get"], out


def test_gcp_state_leaves_out_the_keys_that_google_changes_itself(gcp):
    a = gcp.w.account("deployer"); mine = gcp.w.sa_key(a); gcp.w.sa_key(a, managed="SYSTEM_MANAGED")
    out = gcp.run("gcp-save-state")
    assert out.code == 0 and [k["name"].split("/")[-1] for k in folder(gcp)[f"keys-{a}"]] == [mine], out


def test_gcp_state_says_when_a_zone_was_missing(gcp):
    """gcloud ends well and only warns when it can't reach a zone"""
    gcp.w.vm("web"); gcp.w.unreachable = ["europe-west1-b"]
    out = gcp.run("gcp-save-state")
    assert out.code == 1 and "ONLY PARTLY READ: machines" in out and "europe-west1-b" in out and "NOT COMPLETE" in out and "Copy the folder" not in out, out
    assert folder(gcp)["machines"][0]["name"] == "web"


def test_gcp_state_stops_in_another_project(gcp):
    out = gcp.run("gcp-save-state", PROJECT="someone-else")
    assert out.code == 1 and "STOPPED" in out and not list(pathlib.Path(gcp.dir).glob("gcp-state*")), out


# ---- trying an old Google token again. The real address stays in the script, and a stand-in for curl's name lookup sends it to the simulation
@pytest.fixture
def token(gcp):
    gcp.sa = gcp.w.account("deployer", "roles/editor"); gcp.values["GCP_ACCOUNT"] = gcp.sa
    gcp.token = gcp.w.signs_in(gcp.sa, gcp.w.sa_key(gcp.sa))
    d = pathlib.Path(gcp.dir); (d / "canary.token").write_text(gcp.token + "\n"); (d / "bin").mkdir()
    (d / "left").write_text("3000")
    (d / "bin" / "curl").write_text(f'#!/bin/bash\necho "$*" >> {d}/args\ncase "$*" in *tokeninfo) cat > {d}/asked; echo "{{\\"expires_in\\": \\"$(cat {d}/left)\\"}}"; exit;; esac\nexec /usr/bin/curl "${{@/#https:\\/\\/cloudresourcemanager.googleapis.com/{GURL}/cloudresourcemanager}}"\n')
    (d / "bin" / "curl").chmod(0o755)
    # a clock on which every look is 8 seconds later, so that the end of a token doesn't take an hour to arrive
    (d / "bin" / "date").write_text(f'#!/bin/bash\nif [ "$1" = +%s ]; then n=$(cat {d}/n 2>/dev/null || echo 0); echo $((n+8)) > {d}/n; echo $n; else exec /bin/date "$@"; fi\n')
    (d / "bin" / "date").chmod(0o755)
    gcp.path = {"PATH": f"{d}/bin:" + os.environ["PATH"]}
    return gcp


def left(gcp, seconds):
    """What Google says about how long the token has. The loop stops two minutes before"""
    (pathlib.Path(gcp.dir) / "left").write_text(str(seconds))


@pytest.mark.parametrize("how", ["account", "role"])
def test_gcp_replay_sees_the_cut(token, how):
    left(token, 301)
    def cut():
        time.sleep(3)
        r = token.run("gcp-cut-service-account", RUN="yes") if how == "account" else token.run("gcp-strip-roles", RUN="yes", WHO=f"serviceAccount:{token.sa}")
        assert r.code == 0, r
    out = replay(token, "gcp-replay", cut, token.path, EVERY="1", seconds=60)
    assert out.code == 0 and "STILL ALLOWED" in out and ("refused (401)" if how == "account" else "refused (403)") in out and "Allowed for the last time" in out, out
    assert token.token in (pathlib.Path(token.dir) / "asked").read_text()
    assert token.token not in (pathlib.Path(token.dir) / "args").read_text() and token.token not in out.text


def test_gcp_replay_that_never_was_refused(token):
    left(token, 301)
    out = replay(token, "gcp-replay", lambda: None, token.path, EVERY="0")
    assert out.code == 1 and "NOT PROVEN" in out, out


def test_gcp_replay_refuses_what_proves_nothing(token):
    run = lambda **s: replay(token, "gcp-replay", lambda: None, token.path, **s)
    left(token, 200); out = run(); assert out.code == 1 and "200 seconds left" in out, out
    left(token, "no"); out = run(); assert out.code == 1 and "0 seconds left" in out, out
    left(token, 3000); out = run(TRY="https://evil.example/x"); assert out.code == 1 and "must not go" in out, out
    out = run(TRY="https://googleapis.com.evil.example/x"); assert out.code == 1 and "must not go" in out, out
    (pathlib.Path(token.dir) / "canary.token").write_text("nobody"); out = run(); assert out.code == 1 and "refused before" in out, out
    (pathlib.Path(token.dir) / "canary.token").write_text('x"\nurl = "https://evil.example'); out = run(); assert out.code == 1 and "doesn't hold a token" in out, out


# ---- the short commands on these pages, taken from the pages themselves
def short(page, title):
    text = (ROOT / "content" / page).read_text()
    return re.search(rf'(?ms)^```bash [^\n]*title="{re.escape(title)}"\n(.*?)^```$', text)[1]


def sh(cloud, text, env=None):
    for k, v in cloud.values.items():
        text = text.replace("{{%s}}" % k, v)
    assert "{{" not in text, text
    return Out(subprocess.run(["bash", "-ec", text], cwd=cloud.dir, env={**cloud.env(), **(env or {})}, capture_output=True, text=True, timeout=60))


def metadata(answers, needs):
    """A machine's metadata service that wants the right header, and answers with what is given"""
    from http.server import BaseHTTPRequestHandler, HTTPServer
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do(self):
            name, value = needs
            right = self.command == "PUT" or self.headers.get(name) == value
            body = answers.get(self.path) if right else None
            self.send_response(200 if body is not None else 401); self.end_headers(); self.wfile.write((body or "no").encode())
        do_GET = do_PUT = do
    s = HTTPServer(("127.0.0.1", 0), H); threading.Thread(target=s.serve_forever, daemon=True).start()
    return f"127.0.0.1:{s.server_port}"


def test_aws_short_commands(aws):
    aws.user("deploy"); aws.role("web-role", trust="arn:aws:iam::123456789012:root"); aws.values["AWS_ROLE"] = "web-role"
    out = sh(aws, short("61-aws-first15.md", "The keys of one user").replace("NAME", "deploy")); assert out.code == 0 and "AKIA" in out, out
    out = sh(aws, short("63-aws-prepare.md", "Who are you, and who may take your role?").replace("NAME", "web-role")); assert out.code == 0 and "sts:AssumeRole" in out, out
    f = pathlib.Path(aws.dir) / "canary.json"
    out = sh(aws, short("68-aws-prove.md", "Before the cut: save a session of the role")); assert out.code == 0 and out.text == "", out
    assert json.loads(f.read_text())["Credentials"]["AccessKeyId"].startswith("ASIA") and f.stat().st_mode & 0o77 == 0
    keys = {"AccessKeyId": "ASIAEXAMPLEEXAMPLE02", "SecretAccessKey": "s", "Token": "t"}
    at = metadata({"/latest/api/token": "tok", "/latest/meta-data/iam/security-credentials/": "web-role", "/latest/meta-data/iam/security-credentials/web-role": json.dumps(keys)}, ("X-aws-ec2-metadata-token", "tok"))
    out = sh(aws, short("68-aws-prove.md", "On the machine, before the cut: save the session it hands out").replace("169.254.169.254", at))
    assert out.code == 0 and json.loads(f.read_text()) == keys, out


def test_aws_what_changed(aws):
    look = short("68-aws-prove.md", "Which files changed, and what changed in users, roles and policies?")
    old, new = [{"RoleDetailList": [{"Arn": f"arn:{n}", "RoleName": n, "RoleLastUsed": {"LastUsedDate": day}} for n in names]} for names, day in ((["a", "b"], "1"), (["evil", "b", "a"], "2"))]
    for name, iam in ("BEFORE", old), ("AFTER", new):
        d = pathlib.Path(aws.dir) / f"aws-state-{name}"; d.mkdir(); (d / "iam.json").write_text(json.dumps(iam))
    out = sh(aws, look); assert out.code == 0 and "iam.json differ" in out, out
    assert '+      "RoleName": "evil"' in out and "LastUsed" not in out and not re.search(r"(?m)^-[^-]", out.text), out


def test_aws_shared_copies(aws):
    from test_aws_trace import event
    look = short("68-aws-prove.md", "Disk copies, images and database copies that were shared, and with whom")
    aws.values["AWS_REGION"] = "us-east-1"
    out = sh(aws, look); assert out.code == 0 and out.text == "", out
    for name in "ModifySnapshotAttribute", "ModifyImageAttribute", "ModifyDBSnapshotAttribute", "ModifyDBClusterSnapshotAttribute", "CreateSnapshot":
        event(name, "AKIAEXAMPLEEXAMPLE01", write=True, request={"with": f"999-{name}"})
    out = sh(aws, look); assert out.code == 0 and out.text.count("999-") == 4 and "CreateSnapshot" not in out, out
    assert out.text.count('"worked"') == 4, out
    aws_sim.EVENTS[0]["raw"]["errorCode"] = "Client.UnauthorizedOperation"      # a try that was refused has to look different
    out = sh(aws, look); assert out.text.count('"worked"') == 3 and "Client.UnauthorizedOperation" in out, out


def test_aws_rules_are_still_there(aws):
    look = short("68-aws-prove.md", "Is each rule still there?")
    k = aws.user("deploy"); aws.role("web-role"); aws.values.update(AWS_ROLE="web-role", AWS_KEY=k["AccessKeyId"])
    text = look.replace("NAME", "deploy")
    for n, v in aws.values.items(): text = text.replace("{{%s}}" % n, v)
    run = lambda: Out(subprocess.run(["bash", "-c", text], cwd=aws.dir, env=aws.env(), capture_output=True, text=True, timeout=60))
    assert run().text.count("NoSuchEntity") == 3
    assert aws.run("aws-cut-key", RUN="yes").code == 0 and aws.run("aws-cut-role", RUN="yes", WHAT="all").code == 0
    out = run(); assert "NoSuchEntity" not in out and out.text.count('"Deny"') == 3 and "Inactive" in out, out
    aws.iam.delete_user_policy(UserName="deploy", PolicyName="IR-Contain"); aws.iam.delete_role_policy(RoleName="web-role", PolicyName="IR-Contain-Sessions")
    assert run().text.count("NoSuchEntity") == 2


def test_gcp_short_commands(gcp):
    a = gcp.w.account("deployer", "roles/editor"); gcp.values["GCP_ACCOUNT"] = a
    gcp.w.hmac["GOOG1E"] = {"kind": "storage#hmacKeyMetadata", "accessId": "GOOG1E", "id": f"{P}/GOOG1E", "projectId": P, "serviceAccountEmail": a, "state": "ACTIVE", "etag": "x"}
    out = sh(gcp, short("72-gcp-tokens.md", "HMAC keys of service accounts, and whose they are")); assert out.code == 0 and "GOOG1E" in out and a in out, out
    off = short("72-gcp-tokens.md", "Switch one off").replace("ACCESS_ID", "GOOG1E")
    out = sh(gcp, off); assert out.code == 0 and gcp.w.hmac["GOOG1E"]["state"] == "INACTIVE", out
    out = sh(gcp, off.replace("--deactivate", "--activate")); assert out.code == 0 and gcp.w.hmac["GOOG1E"]["state"] == "ACTIVE", out
    who = short("73-gcp-prepare.md", "Who are you, and which roles do you have on the project itself?")
    out = sh(gcp, who); assert out.code == 0 and "roles/owner" in out and "roles/editor" not in out, out
    f = pathlib.Path(gcp.dir) / "canary.token"
    out = sh(gcp, short("78-gcp-prove.md", "Before the cut: save a token of the account")); assert out.code == 0, out
    assert gcp.w.member(f.read_text().strip()) == "serviceAccount:" + a and f.stat().st_mode & 0o77 == 0
    at = metadata({"/computeMetadata/v1/instance/service-accounts/default/token": '{"access_token":"ya29.a-b_c","expires_in":3000,"token_type":"Bearer"}'}, ("Metadata-Flavor", "Google"))
    out = sh(gcp, short("78-gcp-prove.md", "On the machine, before the cut: save the token it hands out").replace("metadata.google.internal", at))
    assert out.code == 0 and f.read_text().strip() == "ya29.a-b_c", out
    assert not gcp.w.unknown and not gcp.w.wrong, (gcp.w.unknown, gcp.w.wrong)
