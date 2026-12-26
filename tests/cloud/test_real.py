"""What a real cloud does and a simulated one doesn't: answers that lag, a clock that is wrong, groups that delete machines"""
import json, os, re, stat, time
import pytest
import gcp_sim
from conftest import ACCOUNT, aws_sim, fill
from gcp_env import gcp  # noqa: F401

# Stands in front of the real program. After the first change, the named question gets the answer from before, three times
OLD = '''#!/usr/bin/env python3
import hashlib, os, re, subprocess, sys
op, real, args = {op!r}, {real!r}, sys.argv[1:]
d = {dir!r}
line = " ".join(args)
mine = op in line
f = lambda n: os.path.join(d, n)
key = f("a" + hashlib.md5(line.encode()).hexdigest())
if mine and os.path.exists(f("changed")):
    n = int(open(f("n")).read()) if os.path.exists(f("n")) else 0
    if n < 3:
        open(f("n"), "w").write(str(n + 1))
        if os.path.exists(key):
            sys.stdout.write(open(key).read()); sys.exit(0)
        sys.stderr.write("not found (yet)\\n"); sys.exit(1)
p = subprocess.run([real, *args], stdout=subprocess.PIPE, text=True)
sys.stdout.write(p.stdout)
if mine and p.returncode == 0:
    open(key, "w").write(p.stdout)
if re.search(r" (put|update|disable|delete|create|modify|attach|detach|add|enable)", " " + line):
    open(f("changed"), "w").write("")
sys.exit(p.returncode)
'''


def behind(cloud, program, op):
    real = os.popen(f"command -v {program}").read().strip()
    d = cloud.dir / "lag"
    d.mkdir()
    put(cloud, program, OLD.format(op=op, real=real, dir=str(d)))
    return lambda: int((d / "n").read_text()) if (d / "n").exists() else 0


def put(cloud, name, text):
    b = cloud.dir / "bin"
    b.mkdir(exist_ok=True)
    (b / name).write_text(text)
    (b / name).chmod(0o755)
    env = type(cloud).env
    cloud.env = lambda: {**env(cloud), "PATH": f"{b}:{os.environ['PATH']}"}


@pytest.mark.parametrize("op", ["iam list-access-keys", "iam get-user-policy"])
def test_a_key_when_aws_answers_late(aws, op):
    k = aws.user("shop")
    aws.values["AWS_KEY"] = k["AccessKeyId"]
    n = behind(aws, "aws", op)
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code == 0 and n() == 3 and "is cut off" in out, out


def test_a_role_when_aws_answers_late(aws):
    aws.role("web-role"); aws.values["AWS_ROLE"] = "web-role"
    n = behind(aws, "aws", "iam list-role-policies")
    out = aws.run("aws-cut-role", RUN="yes", WHAT="all")
    assert out.code == 0 and n() == 3, out


def cut_time(aws):
    p = aws.iam.get_role_policy(RoleName="web-role", PolicyName="IR-Contain-Sessions")["PolicyDocument"]
    return p["Statement"][0]["Condition"]["DateLessThan"]["aws:TokenIssueTime"]


def test_a_role_when_your_clock_is_slow(aws):
    """The time in the rule is Amazon's. Here Amazon is ten minutes ahead of the computer"""
    aws.role("web-role"); aws.values["AWS_ROLE"] = "web-role"
    ahead = time.time() + 600
    put(aws, "curl", "#!/bin/sh\nprintf 'HTTP/1.1 200 OK\\r\\nDate: %s\\r\\n\\r\\n' '" + time.strftime("%a, %d %b %Y %H:%M:%S GMT", time.gmtime(ahead)) + "'\n")
    out = aws.run("aws-cut-role", RUN="yes")
    assert out.code == 0 and cut_time(aws) == time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(int(ahead) + 30)), (cut_time(aws), out)
    put(aws, "curl", "#!/bin/sh\nexit 6\n")
    out = aws.run("aws-cut-role", RUN="yes")
    assert out.code == 0 and "clock of your computer" in out, out
    assert abs(aws_time(cut_time(aws)) - time.time() - 30) < 20


def aws_time(t):
    import calendar
    return calendar.timegm(time.strptime(t, "%Y-%m-%dT%H:%M:%SZ"))


def test_role_undo_with_nothing_there(aws):
    aws.role("web-role"); aws.values["AWS_ROLE"] = "web-role"
    out = aws.run("aws-cut-role", RUN="undo")
    assert out.code == 0 and "Neither rule" in out and out.changed == [], out


def freeze(aws):
    o = aws.client("organizations")
    o.create_organization(FeatureSet="ALL")
    r = o.list_roots()["Roots"][0]["Id"]
    if not any(t["Type"] == "SERVICE_CONTROL_POLICY" for t in o.list_roots()["Roots"][0]["PolicyTypes"]):
        o.enable_policy_type(RootId=r, PolicyType="SERVICE_CONTROL_POLICY")
    a = o.create_account(Email="shop@example.com", AccountName="shop")["CreateAccountStatus"]["AccountId"]
    aws.values.update(AWS_ACCOUNT=a, AWS_RESPONDER_ROLE=f"arn:aws:iam::{a}:role/ir")
    return a


def test_a_freeze_when_aws_answers_late_or_refuses(aws):
    freeze(aws)
    n = behind(aws, "aws", "organizations list-policies-for-target")
    out = aws.run("aws-freeze-account", RUN="yes")
    assert out.code == 0 and n() == 3 and "is attached" in out, out
    real = os.popen("command -v aws").read().strip()
    put(aws, "aws", f'#!/bin/sh\ncase "$*" in *"organizations delete-policy"*) echo PolicyInUseException >&2; exit 254 ;; esac\nexec {real} "$@"\n')
    out = aws.run("aws-freeze-account", RUN="undo")
    assert out.code != 0 and "is open again, but" in out, out
    put(aws, "aws", f'#!/bin/sh\ncase "$*" in *"organizations attach-policy"*) echo ConstraintViolationException >&2; exit 254 ;; esac\nexec {real} "$@"\n')
    out = aws.run("aws-freeze-account", RUN="yes")
    assert out.code != 0 and "NOT FROZEN" in out and "10" in out, out


def machine(aws):
    ec2 = aws.client("ec2")
    ami = ec2.describe_images()["Images"][0]["ImageId"]
    i = ec2.run_instances(ImageId=ami, MinCount=1, MaxCount=1)["Instances"][0]["InstanceId"]
    aws.values["AWS_INSTANCE"] = i
    return ec2, i


@pytest.mark.parametrize("op", ["ec2 describe-instances --instance-ids", "ec2 describe-security-group-rules"])
def test_a_machine_when_aws_answers_late(aws, op):
    ec2, i = machine(aws)
    n = behind(aws, "aws", op)
    out = aws.run("aws-isolate-instance", RUN="yes")
    assert out.code == 0 and n() == 3, out
    sg = ec2.describe_instances(InstanceIds=[i])["Reservations"][0]["Instances"][0]["NetworkInterfaces"][0]["Groups"][0]["GroupId"]
    assert ec2.describe_security_group_rules(Filters=[{"Name": "group-id", "Values": [sg]}])["SecurityGroupRules"] == []


def test_the_metadata_call_names_the_endpoint(aws):
    """AWS documents that http-tokens needs http-endpoint next to it. moto doesn't mind"""
    ec2, i = machine(aws)
    n = behind(aws, "aws", "MetadataOptions.HttpTokens")
    out = aws.run("aws-require-imdsv2", RUN="yes", REGIONS="us-east-1")
    assert out.code == 0 and n() == 3, out
    out = aws.run("aws-require-imdsv2", RUN="undo")
    assert out.code == 0, out
    for m in re.findall(r"modify-instance-metadata-options.*", fill("aws-require-imdsv2", {}, {})):
        assert "--http-endpoint enabled" in m
    ec2.modify_instance_metadata_options(InstanceId=i, HttpTokens="optional", HttpEndpoint="disabled")
    out = aws.run("aws-require-imdsv2", RUN="yes", REGIONS="us-east-1")
    assert out.code == 0 and i not in out, "one without a metadata service must not get it switched on"


def test_metadata_undo_when_a_machine_is_gone(aws):
    ec2, a = machine(aws)
    _, b = machine(aws)
    assert aws.run("aws-require-imdsv2", RUN="yes", REGIONS="us-east-1").code == 0
    record = aws.dir / "before-imdsv2-123456789012.txt"
    record.write_text("us-east-1 i-0123456789abcdef0 optional\n" + record.read_text())
    ec2.terminate_instances(InstanceIds=[a])
    out = aws.run("aws-require-imdsv2", RUN="undo")
    assert out.code == 0 and "i-0123456789abcdef0 has been deleted" in out and f"{a} has been deleted" in out and not record.exists(), out
    assert ec2.describe_instances(InstanceIds=[b])["Reservations"][0]["Instances"][0]["MetadataOptions"]["HttpTokens"] == "optional"
    aws.run("aws-require-imdsv2", RUN="yes", REGIONS="us-east-1")
    aws_sim.FAIL["ModifyInstanceMetadataOptions"] = (500, "InternalError")
    out = aws.run("aws-require-imdsv2", RUN="undo")
    assert out.code != 0 and "FAILED" in out and record.exists(), out


def test_public_and_secrets_when_aws_answers_late(aws):
    s3 = aws.client("s3"); s3.create_bucket(Bucket="web")
    n = behind(aws, "aws", "get-public-access-block --bucket web")
    out = aws.run("aws-close-public", RUN="yes", BUCKETS="web", REGIONS="us-east-1")
    assert out.code == 0 and n() == 3, out


def test_secrets_when_aws_answers_late(aws):
    aws.client("secretsmanager").create_secret(Name="db", SecretString="x")
    n = behind(aws, "aws", "--query ResourcePolicy")
    out = aws.run("aws-close-secrets", RUN="yes")
    assert out.code == 0 and n() == 3, out


@pytest.mark.parametrize("sticks", [True, False])
def test_the_second_factors_of_a_user_pool_survive(aws, sticks):
    c = aws.client("cognito-idp")
    p = c.create_user_pool(PoolName="app", MfaConfiguration="OPTIONAL")["UserPool"]["Id"]
    c.set_user_pool_mfa_config(UserPoolId=p, MfaConfiguration="OPTIONAL", SoftwareTokenMfaConfiguration={"Enabled": True})
    aws.values["AWS_USER_POOL"] = p
    aws_sim.MFA_RESET.append(p)
    if not sticks:
        aws_sim.FAIL["SetUserPoolMfaConfig"] = (400, "AccessDeniedException")
    out = aws.run("aws-close-signup", RUN="yes")
    if sticks:
        assert out.code == 0 and c.get_user_pool_mfa_config(UserPoolId=p)["SoftwareTokenMfaConfiguration"] == {"Enabled": True}, out
    else:
        assert out.code != 0 and "second factors" in out, out
        assert json.loads((aws.dir / f"before-signup-{p}.json").read_text())["SecondFactors"]["SoftwareTokenMfaConfiguration"] == {"Enabled": True}


# ---- Google
@pytest.mark.parametrize("op", ["service-accounts describe", "keys list"])
def test_a_service_account_when_google_answers_late(gcp, op):
    a = gcp.w.account("ci", "roles/editor"); gcp.w.sa_key(a)
    gcp.values["GCP_ACCOUNT"] = a
    n = behind(gcp, "gcloud", op)
    out = gcp.run("gcp-cut-service-account", RUN="yes")
    assert out.code == 0 and n() == 3, out


def test_not_while_gcloud_acts_as_someone_else(gcp):
    a = gcp.w.account("ci", "roles/editor"); gcp.values["GCP_ACCOUNT"] = a
    env = gcp.env
    gcp.env = lambda: {**env(), "CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT": "robot@x.iam.gserviceaccount.com"}
    for name in ("gcp-cut-service-account", "gcp-strip-roles"):
        out = gcp.run(name, RUN="yes")
        assert out.code != 0 and "Run this as yourself" in out and out.changed == [], out


def test_roles_of_an_account_that_is_gone_dont_block_the_undo(gcp):
    gone = f"deleted:serviceAccount:old@{gcp_sim.PROJECT}.iam.gserviceaccount.com?uid=123"
    gcp.w.grant(gone, "roles/editor"); gcp.w.grant("user:dev@example.com", "roles/viewer")
    assert gcp.run("gcp-strip-roles", RUN="yes").code == 0
    out = gcp.run("gcp-strip-roles", RUN="undo")
    now = json.dumps(gcp.w.policies[gcp_sim.PROJECT] if hasattr(gcp.w, "policies") else gcp.w.policy)
    assert out.code == 0 and "no longer exists: " + gone in out and "dev@example.com" in now and "deleted:" not in now, out


def test_a_machine_in_a_group_is_taken_out_first(gcp):
    mig = f"projects/{gcp_sim.NUMBER}/zones/us-central1-a/instanceGroupManagers/web-mig"
    gcp.w.vm("svc", created_by=mig); gcp.w.migs["web-mig"] = ["svc"]
    gcp.values["GCP_VM"] = "svc"
    out = gcp.run("gcp-isolate-vm")
    assert out.code == 0 and "abandon-instances web-mig --instances svc --zone us-central1-a" in out, out
    out = gcp.run("gcp-isolate-vm", RUN="yes")
    assert out.code != 0 and "out of its group first" in out and out.changed == [], out
    gcp.w.migs["web-mig"] = []      # the label stays on the machine
    out = gcp.run("gcp-isolate-vm", RUN="yes")
    assert out.code == 0 and "abandon" not in out and not gcp_sim.reaches("svc", "EGRESS"), out


def test_a_machine_when_google_answers_late(gcp):
    gcp.w.vm("web"); gcp.values["GCP_VM"] = "web"
    n = behind(gcp, "gcloud", "compute instances describe")
    out = gcp.run("gcp-isolate-vm", RUN="yes")
    assert out.code == 0 and n() == 3, out


def test_data_when_google_answers_late(gcp):
    gcp_sim.new_bucket("web"); gcp_sim.secret("db", "ENABLED"); gcp_sim.api_key("maps")
    for name, op in (("gcp-close-buckets", "buckets describe"), ("gcp-close-secrets", "versions list"), ("gcp-cut-api-keys", "api-keys list")):
        n = behind(gcp, "gcloud", op)
        out = gcp.run(name, RUN="yes")
        assert out.code == 0 and n() == 3, out
        (gcp.dir / "lag").rename(gcp.dir / f"lag-{name}")


def test_it_refuses_other_shells(aws):
    import pathlib, subprocess
    from conftest import ROOT
    for f in sorted((ROOT / "shell").glob("*.sh")):
        p = subprocess.run(["bash", "-c", "unset BASH_VERSION\n" + fill(f.stem, {}, {})], capture_output=True, text=True, cwd=aws.dir, env=aws.env())
        assert p.returncode != 0 and "needs bash" in p.stderr, (f.name, p.stderr)
