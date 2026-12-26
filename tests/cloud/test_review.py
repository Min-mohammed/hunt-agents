"""What two reviewers found. Each of these failed before the script was changed."""
import copy, json, time
import pytest
import aws_sim, gcp_sim
from gcp_env import gcp, ME
from test_aws_key import stolen, status
from test_aws_role import web as _web, ago
from test_aws_instance import web, look
from test_aws_data import buckets, secrets, signup, machines, pools, tokens, utc
from test_gcp import leaked, roles, flat, vm, P

utc_ = utc


def test_key_a_policy_that_vanished_is_noticed(aws, monkeypatch):
    """An attacker who watches can take the denial away again at once"""
    from moto.iam.models import IAMBackend
    stolen(aws)
    monkeypatch.setattr(IAMBackend, "put_user_policy", lambda *a, **k: None)
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code != 0 and "is cut off" not in out, out


def test_key_undo_can_leave_a_second_key_off(aws):
    key, second = stolen(aws)
    out = aws.run("aws-cut-key", RUN="yes")
    assert time.strftime("%Y-%m-%d", time.gmtime()) in out, "it shows when each key was made"
    aws.run("aws-cut-key", RUN="undo", ALSO_OFF=second)
    assert set(status(aws).values()) == {"Inactive"}


def test_key_record_is_used_up_by_undo(aws):
    key, second = stolen(aws)
    aws.run("aws-cut-key", RUN="yes"); aws.run("aws-cut-key", RUN="undo")
    aws.iam.update_access_key(UserName="deploy-bot", AccessKeyId=second, Status="Inactive")
    aws.run("aws-cut-key", RUN="yes"); aws.run("aws-cut-key", RUN="undo")
    assert status(aws)[second] == "Inactive"


def test_role_undo_keeps_old_sessions_out_until_they_have_run_out(aws):
    _web(aws)
    aws.run("aws-cut-role", RUN="yes", WHAT="all")
    out = aws.run("aws-cut-role", RUN="undo")
    assert out.code == 0 and aws.can(role="web-role", issued=ago(60)) == "Allowed" and aws.can(role="web-role", issued=ago(-60)) == "ExplicitlyDenied" and "run out" in out, out
    out = aws.run("aws-cut-role", RUN="undo", OLD="yes")
    assert out.code == 0 and aws.can(role="web-role", issued=ago(-60)) == "Allowed", out


def test_role_undo_after_they_have_run_out(aws):
    _web(aws)
    aws.iam.put_role_policy(RoleName="web-role", PolicyName="IR-Contain-Sessions", PolicyDocument=json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Deny", "Action": "*", "Resource": "*", "Condition": {"DateLessThan": {"aws:TokenIssueTime": ago(-13 * 3600)}}}]}))
    out = aws.run("aws-cut-role", RUN="undo")
    assert out.code == 0 and aws.iam.list_role_policies(RoleName="web-role")["PolicyNames"] == ["work"], out


def test_role_policy_that_vanished(aws, monkeypatch):
    from moto.iam.models import IAMBackend
    _web(aws)
    monkeypatch.setattr(IAMBackend, "put_role_policy", lambda *a, **k: None)
    for what in ("sessions", "all"):
        out = aws.run("aws-cut-role", RUN="yes", WHAT=what)
        assert out.code != 0 and "cut off" not in out, out


def test_spot_machine(web):
    from moto.ec2.models import ec2_backends
    web.ec2.modify_instance_attribute(InstanceId=web.id, InstanceInitiatedShutdownBehavior={"Value": "terminate"})
    i = ec2_backends["123456789012"]["us-east-1"].get_instance(web.id); i.spot = True; i.instance_lifecycle = "spot"
    out = web.run("aws-isolate-instance", RUN="yes")
    assert out.code == 0 and "Spot" in out, out
    out = web.run("aws-isolate-instance", RUN="undo"); assert out.code == 0 and "ec2:ModifyInstanceAttribute" not in out.changed, "the cut left these settings alone"


@pytest.mark.parametrize("name", ["g", "a,b"])
def test_two_machines_of_one_group(web, name):
    s, e = web.client("autoscaling"), web.ec2
    lt = e.create_launch_template(LaunchTemplateName="t", LaunchTemplateData={"ImageId": e.describe_images()["Images"][0]["ImageId"], "InstanceType": "t3.micro"})["LaunchTemplate"]["LaunchTemplateId"]
    s.create_auto_scaling_group(AutoScalingGroupName=name, MinSize=2, MaxSize=2, LaunchTemplate={"LaunchTemplateId": lt}, VPCZoneIdentifier=web.net["SubnetId"])
    a, b = (x["InstanceId"] for x in s.describe_auto_scaling_groups()["AutoScalingGroups"][0]["Instances"])
    paused = lambda: {p["ProcessName"] for p in s.describe_auto_scaling_groups()["AutoScalingGroups"][0]["SuspendedProcesses"]}
    for i in (a, b): assert web.run("aws-isolate-instance", INSTANCE=i, RUN="yes").code == 0
    out = web.run("aws-isolate-instance", INSTANCE=a, RUN="undo")
    assert out.code == 0 and "Terminate" in paused(), "the group would delete the one that is still isolated"
    out = web.run("aws-isolate-instance", INSTANCE=b, RUN="undo")
    assert out.code == 0 and paused() == set(), out


def test_images_that_are_public_already(buckets):
    e = buckets.client("ec2")
    base = e.describe_images()["Images"][0]["ImageId"]
    i = e.run_instances(ImageId=base, MinCount=1, MaxCount=1)["Instances"][0]["InstanceId"]
    ami = e.create_image(InstanceId=i, Name="ours")["ImageId"]
    e.modify_image_attribute(ImageId=ami, LaunchPermission={"Add": [{"Group": "all"}]})
    public = lambda: {"Group": "all"} in e.describe_image_attribute(ImageId=ami, Attribute="launchPermission")["LaunchPermissions"]
    out = buckets.run("aws-close-public", REGIONS="us-east-1"); assert ami in out and public(), out
    out = buckets.run("aws-close-public", RUN="yes", REGIONS="us-east-1")
    assert out.code == 0 and not public() and "10 minutes" in out, out
    aws_sim.FAIL["ModifyImageAttribute"] = (400, "OperationNotPermitted")      # AWS can take 10 minutes to lift the block
    out = buckets.run("aws-close-public", RUN="undo"); assert out.code != 0 and "Run undo again" in out and not public(), out
    aws_sim.FAIL.clear()
    out = buckets.run("aws-close-public", RUN="undo"); assert out.code == 0 and public(), out


def test_public_list_that_cannot_be_read(buckets):
    aws_sim.FAIL["GET /?x-id=ListBuckets"] = aws_sim.FAIL["GET /?"] = (403, "AccessDenied")
    out = buckets.run("aws-close-public", REGIONS="us-east-1")
    assert "can't be listed" in out, out


def test_records_are_used_up(buckets, gcp):
    a = buckets
    acct = lambda v: a.ctl.put_public_access_block(AccountId="123456789012", PublicAccessBlockConfiguration=dict(BlockPublicAcls=v, IgnorePublicAcls=v, BlockPublicPolicy=v, RestrictPublicBuckets=v))
    a.run("aws-close-public", RUN="yes", REGIONS="us-east-1"); a.run("aws-close-public", RUN="undo")
    acct(True)
    out = a.run("aws-close-public", RUN="undo"); assert out.code != 0 and out.changed == [], out
    gcp_sim.new_bucket("site"); gcp_sim.secret("db", "ENABLED"); gcp_sim.api_key("k")
    for s in ("gcp-close-buckets", "gcp-close-secrets", "gcp-cut-api-keys"):
        assert gcp.run(s, RUN="yes").code == 0 and gcp.run(s, RUN="undo").code == 0
        out = gcp.run(s, RUN="undo"); assert out.code != 0 and out.changed == [], out


def test_secrets_policy_that_vanished(secrets, monkeypatch):
    from moto.secretsmanager.models import SecretsManagerBackend as B
    monkeypatch.setattr(B, "put_resource_policy", lambda self, secret_id, policy: ("a", "b"))
    out = secrets.run("aws-close-secrets", RUN="yes")
    assert out.code != 0 and "are closed" not in out, out


def test_signup_identity_pool_added_in_a_second_run(signup):
    a = signup; g = pools(a)[1]
    a.run("aws-close-signup", RUN="yes"); a.run("aws-close-signup", RUN="yes", IDENTITY_POOL=a.ident)
    out = a.run("aws-close-signup", RUN="undo", IDENTITY_POOL=a.ident)
    assert out.code == 0 and pools(a)[1] == g, out


def test_objects_two_versions_in_one_second_suspended_and_acl(aws, monkeypatch):
    s = aws.client("s3"); aws.values["AWS_BUCKET"] = "web"
    s.create_bucket(Bucket="web"); s.put_bucket_versioning(Bucket="web", VersioningConfiguration={"Status": "Enabled"})
    while time.time() % 1 > 0.2: time.sleep(0.05)
    s.put_object(Bucket="web", Key="x", Body=b"first"); s.put_object(Bucket="web", Key="x", Body=b"secnd", ACL="public-read")
    time.sleep(2); since = utc(); s.put_object(Bucket="web", Key="x", Body=b"owned")
    out = aws.run("aws-restore-objects", SINCE=since, RUN="yes")
    assert out.code == 0 and s.get_object(Bucket="web", Key="x")["Body"].read() == b"secnd", out
    assert any(g["Grantee"].get("URI", "").endswith("AllUsers") for g in s.get_object_acl(Bucket="web", Key="x")["Grants"]), "the page was public before, and is again"
    s.put_bucket_versioning(Bucket="web", VersioningConfiguration={"Status": "Suspended"})
    out = aws.run("aws-restore-objects", SINCE=since, RUN="yes")
    assert out.code != 0 and "STOPPED" in out and out.changed == [], out


def test_trace_keeps_the_old_file_when_nothing_could_be_read_and_checks_the_account(aws):
    from test_aws_trace import artex, KEY
    artex(aws); aws.run("aws-trace-key", REGIONS="us-east-1"); f = aws.dir / f"trace-{KEY}.jsonl"; was = f.read_text()
    aws_sim.FAIL["LookupEvents"] = (400, "AccessDeniedException")
    out = aws.run("aws-trace-key", REGIONS="us-east-1")
    assert out.code != 0 and f.read_text() == was and "No events" not in out, out
    out = aws.run("aws-trace-key", ACCOUNT="999999999999"); assert out.code != 0 and "999999999999" in out, out


def test_google_trace_keeps_the_old_file(gcp):
    f = gcp.dir / "trace-a@example.com.jsonl"; f.write_text("old\n")
    gcp.w.fail["logging.entries.list"] = (403, "PERMISSION_DENIED")
    assert gcp.run("gcp-trace-account", ACCOUNT="a@example.com").code != 0 and f.read_text() == "old\n"


# ---- Google Cloud
def test_service_account_cut_without_the_right_to_read_roles(leaked):
    g = leaked
    g.w.fail["cloudresourcemanager.projects.getIamPolicy"] = g.w.fail["iam.projects.serviceAccounts.getIamPolicy"] = (403, "PERMISSION_DENIED")
    out = g.run("gcp-cut-service-account", RUN="yes")
    assert out.code == 0 and g.http(g.token, "GET", f"iam/v1/projects/{P}/serviceAccounts/{g.sa}") == 401, out


def test_service_account_undo_asks_for_the_stolen_key(leaked):
    g = leaked; g.run("gcp-cut-service-account", RUN="yes")
    out = g.run("gcp-cut-service-account", RUN="undo"); assert out.code != 0 and "STOLEN" in out and out.changed == [], out
    out = g.run("gcp-cut-service-account", RUN="undo", STOLEN="typo"); assert out.code != 0 and out.changed == [], out
    out = g.run("gcp-cut-service-account", RUN="undo", STOLEN="none"); assert out.code == 0 and g.w.signs_in(g.sa, g.key), out


def test_service_account_of_another_project(leaked):
    leaked.w.accounts[leaked.sa]["projectId"] = "someone-else"
    out = leaked.run("gcp-cut-service-account", RUN="yes"); assert out.code != 0 and "someone-else" in out and out.changed == [], out


def test_roles_undo_for_someone_who_is_not_in_the_record(roles):
    roles.run("gcp-strip-roles", RUN="yes")
    out = roles.run("gcp-strip-roles", RUN="undo", WHO="user:malory@example.com")
    assert out.code != 0 and "are back" not in out and out.changed == [], out


def test_secrets_that_cannot_be_listed_again(gcp, monkeypatch):
    gcp_sim.secret("db", "ENABLED"); n = [0]; f, perm, ch = gcp_sim.H[("secretmanager", "secretmanager.projects.secrets.versions.list")]
    def once(p, q, b):
        n[0] += 1
        if n[0] > 1: raise gcp_sim.Err(403, "PERMISSION_DENIED", "expired")
        return f(p, q, b)
    monkeypatch.setitem(gcp_sim.H, ("secretmanager", "secretmanager.projects.secrets.versions.list"), (once, perm, ch))
    out = gcp.run("gcp-close-secrets", RUN="yes"); assert out.code != 0 and "are off" not in out, out


def test_regional_instance_group(gcp):
    gcp.w.vm("svc", created_by=f"projects/{gcp_sim.NUMBER}/regions/us-central1/instanceGroupManagers/web-mig")
    gcp.w.migs["web-mig"] = ["svc"]
    assert "abandon-instances web-mig --instances svc --region us-central1" in gcp.run("gcp-isolate-vm", VM="svc")
