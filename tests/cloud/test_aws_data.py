"""A4 (metadata), A5 (data) and A6 (sign-up): the other ways in and out that were seen in AWS."""
import json, time, urllib.parse, datetime
import pytest
import aws_sim

ME = "arn:aws:iam::123456789012:user/ir-admin"
utc = lambda t=None: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(t))


# ---- machines that hand out credentials to whoever asks, IMDSv1
@pytest.fixture
def machines(aws):
    aws.vm = {}
    for r, tokens in (("us-east-1", "optional"), ("us-east-1", "required"), ("eu-west-1", "optional")):
        e = aws.client("ec2", r)
        i = e.run_instances(ImageId=e.describe_images()["Images"][0]["ImageId"], MinCount=1, MaxCount=1, MetadataOptions={"HttpTokens": tokens})["Instances"][0]["InstanceId"]
        aws.vm[i] = (r, tokens)
    return aws


def tokens(a):
    return {i: a.client("ec2", r).describe_instances(InstanceIds=[i])["Reservations"][0]["Instances"][0]["MetadataOptions"]["HttpTokens"] for i, (r, _) in a.vm.items()}


def test_imds(machines):
    was = tokens(machines)
    out = machines.run("aws-require-imdsv2")
    assert out.code == 0 and out.changed == [] and "2 machines" in out, out
    for _ in range(2):
        out = machines.run("aws-require-imdsv2", RUN="yes")
        assert out.code == 0 and set(tokens(machines).values()) == {"required"} and len(aws_sim.DEFAULTS) == 3, out
    out = machines.run("aws-require-imdsv2", RUN="undo")
    assert out.code == 0 and tokens(machines) == was and aws_sim.DEFAULTS == {}, out


def test_imds_errors(machines):
    for s in ({"ACCOUNT": "999999999999"}, {"RUN": "x"}, {"RUN": "undo"}):
        out = machines.run("aws-require-imdsv2", **{"RUN": "yes", **s})
        assert out.code != 0 and out.changed == [], out
    aws_sim.FAIL["ModifyInstanceMetadataOptions"] = (403, "UnauthorizedOperation")
    out = machines.run("aws-require-imdsv2", RUN="yes", REGIONS="us-east-1")
    assert out.code != 0 and "FAILED" in out, out
    aws_sim.FAIL.clear(); aws_sim.FAIL["DescribeInstances"] = (403, "UnauthorizedOperation")
    out = machines.run("aws-require-imdsv2", REGIONS="us-east-1")
    assert out.code != 0 and "NOT READ: us-east-1" in out, out


# ---- buckets, disk copies and images that anyone can read
PUBLIC = {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": "*", "Action": "s3:GetObject", "Resource": "arn:aws:s3:::site/*"}]}
OPEN = dict(BlockPublicAcls=True, IgnorePublicAcls=False, BlockPublicPolicy=False, RestrictPublicBuckets=False)


@pytest.fixture
def buckets(aws):
    aws.s3, aws.ctl = aws.client("s3"), aws.client("s3control")
    for b in ("site", "private"):
        aws.s3.create_bucket(Bucket=b)
    aws.s3.put_bucket_policy(Bucket="site", Policy=json.dumps(PUBLIC))
    return aws


def block(f):
    try:
        return f()["PublicAccessBlockConfiguration"]
    except Exception as e:
        assert "NoSuchPublicAccessBlock" in str(e)


def test_public_account_wide(buckets):
    a = buckets
    acct = lambda: block(lambda: a.ctl.get_public_access_block(AccountId="123456789012"))
    aws_sim.SHARING[("snapshot", "eu-west-1")] = "block-new-sharing"
    before = dict(aws_sim.SHARING)
    out = a.run("aws-close-public")
    assert out.code == 0 and out.changed == [] and "site" in out and "  private" not in out and "an ACL makes public" in out, out
    for _ in range(2):
        out = a.run("aws-close-public", RUN="yes")
        assert out.code == 0 and set(acct().values()) == {True}, out
        assert aws_sim.SHARING[("snapshot", "us-east-1")] == aws_sim.SHARING[("snapshot", "eu-west-1")] == "block-all-sharing" and aws_sim.SHARING[("image", "us-east-1")] == "block-new-sharing"
    out = a.run("aws-close-public", RUN="undo")
    assert out.code == 0 and acct() is None and "attacker opened" in out, out
    assert {k: v for k, v in aws_sim.SHARING.items() if v != "unblocked"} == before


def test_public_one_bucket(buckets):
    a = buckets
    a.s3.put_public_access_block(Bucket="site", PublicAccessBlockConfiguration=OPEN)
    of = lambda b: block(lambda: a.s3.get_public_access_block(Bucket=b))
    was = of("private")
    out = a.run("aws-close-public", RUN="yes", BUCKETS="site private", REGIONS="us-east-1")
    assert out.code == 0 and set(of("site").values()) == set(of("private").values()) == {True}, out
    assert block(lambda: a.ctl.get_public_access_block(AccountId="123456789012")) is None
    out = a.run("aws-close-public", RUN="undo")
    assert out.code == 0 and of("site") == OPEN and of("private") == was, out


def test_public_errors(buckets):
    for s in ({"ACCOUNT": "999999999999"}, {"RUN": "x"}, {"RUN": "undo"}):
        out = buckets.run("aws-close-public", **{"RUN": "yes", **s})
        assert out.code != 0 and out.changed == [], out
    out = buckets.run("aws-close-public", RUN="yes", BUCKETS="not-there-xyz", REGIONS="us-east-1")
    assert out.code != 0 and "NOT READ: bucket not-there-xyz" in out, out
    aws_sim.FAIL["EnableSnapshotBlockPublicAccess"] = (403, "UnauthorizedOperation")
    out = buckets.run("aws-close-public", RUN="yes", REGIONS="eu-west-1")
    assert out.code != 0 and "STILL OPEN: snapshots eu-west-1" in out, out


def test_public_undo_when_a_bucket_is_gone(buckets):
    a = buckets
    a.s3.create_bucket(Bucket="tmpb")
    a.run("aws-close-public", RUN="yes", BUCKETS="tmpb private", REGIONS="us-east-1")
    a.s3.delete_bucket(Bucket="tmpb")
    out = a.run("aws-close-public", RUN="undo")
    assert out.code != 0 and "bucket tmpb" in out and "take its line out of before-public-123456789012.txt" in out, out
    record = a.dir / "before-public-123456789012.txt"
    record.write_text("".join(l for l in record.read_text().splitlines(True) if " tmpb " not in l))
    out = a.run("aws-close-public", RUN="undo")
    assert out.code == 0 and block(lambda: a.s3.get_public_access_block(Bucket="private")) is None, out


# ---- secrets
@pytest.fixture
def secrets(aws):
    s = aws.sm = aws.client("secretsmanager")
    aws.a = s.create_secret(Name="prod/db", SecretString="x")["ARN"]
    aws.b = s.create_secret(Name="prod/api", SecretString="x")["ARN"]
    aws.old = {"Version": "2012-10-17", "Statement": [{"Sid": "Partner", "Effect": "Allow", "Principal": {"AWS": "arn:aws:iam::999999999999:root"}, "Action": "secretsmanager:GetSecretValue", "Resource": "*"}]}
    s.put_resource_policy(SecretId=aws.b, ResourcePolicy=json.dumps(aws.old))
    aws.role("app"); aws.role("Admin")
    return aws


def policy(a, arn):
    p = a.sm.get_resource_policy(SecretId=arn).get("ResourcePolicy")
    return json.loads(p) if p else None


def reads(a, arn, action="secretsmanager:GetSecretValue", **who):
    return a.can(action, arn, resource_policy=policy(a, arn), **who)


def test_secrets(secrets):
    a = secrets
    adm = dict(role="Admin", issued=utc())
    out = a.run("aws-close-secrets")
    assert out.code == 0 and out.changed == [] and "prod/db" in out and ME in out and "Nobody else can undo" in out and "in us-east-1" in out, out
    assert reads(a, a.a, **adm) == "Allowed"
    for _ in range(2):
        out = a.run("aws-close-secrets", RUN="yes", ALSO="arn:aws:iam::123456789012:role/app")
        assert out.code == 0, out
        for arn in (a.a, a.b):
            for act in ("GetSecretValue", "UpdateSecret", "PutSecretValue", "DeleteSecret", "DeleteResourcePolicy"):
                assert reads(a, arn, "secretsmanager:" + act, **adm) == "ExplicitlyDenied"
            assert reads(a, arn, role="app", issued=utc()) == "Allowed" == reads(a, arn, user="ir-admin")
        assert [s["Sid"] for s in policy(a, a.b)["Statement"]] == ["Partner", "IRContain"]
    out = a.run("aws-close-secrets", RUN="undo")
    assert out.code == 0 and policy(a, a.a) is None and policy(a, a.b) == a.old, out
    # and the record is used up, so a later cut saves what is there by then
    out = a.run("aws-close-secrets", RUN="yes", SECRETS="prod/db")
    assert out.code == 0 and policy(a, a.b) == a.old and policy(a, a.a), out


def test_secrets_a_record_that_was_moved_away(secrets):
    """The page says: move a file out of the folder, and that secret stays closed. A second cut must not save the block as the old policy"""
    a = secrets
    a.run("aws-close-secrets", RUN="yes")
    (d,) = a.dir.glob("before-secrets-*")
    (f,) = [x for x in d.glob("*.json") if "api" in x.name]
    f.rename(a.dir / "kept.json")
    out = a.run("aws-close-secrets", RUN="yes", ALSO="arn:aws:iam::123456789012:role/app")
    assert out.code == 0 and "closed before" in out and not f.exists() and reads(a, a.b, role="app", issued=utc()) == "Allowed", out
    out = a.run("aws-close-secrets", RUN="undo")
    assert out.code == 0 and "1 secrets have their old policy back" in out and "Nobody else" not in out, out
    assert policy(a, a.a) is None and [s["Sid"] for s in policy(a, a.b)["Statement"]] == ["Partner", "IRContain"]


def test_secrets_as_a_role(secrets):
    a = secrets
    arn = a.role("Responder", path="/ir/", trust="arn:aws:iam::123456789012:root")
    c = a.client("sts").assume_role(RoleArn=arn, RoleSessionName="me")["Credentials"]
    a.key, a.secret, a.token = c["AccessKeyId"], c["SecretAccessKey"], c["SessionToken"]
    out = a.run("aws-close-secrets", RUN="yes")
    assert out.code == 0 and arn in out and reads(a, a.a, role="Responder", issued=utc()) == "Allowed" and reads(a, a.a, role="Admin", issued=utc()) == "ExplicitlyDenied", out


def test_secrets_errors(secrets):
    a = secrets
    for s in ({"ACCOUNT": "999999999999"}, {"RUN": "x"}, {"RUN": "undo"}, {"ALSO": "app"}, {"ALSO": "arn:aws:iam::123456789012:role/*"}, {"REGION": "eu-west-1"}):
        out = a.run("aws-close-secrets", **{"RUN": "yes", **s})
        assert out.code != 0 and out.changed == [], (s, out)
    out = a.run("aws-close-secrets", RUN="yes", SECRETS="prod/none prod/db")
    assert out.code != 0 and "NOT READ: prod/none" in out and policy(a, a.a), out
    aws_sim.FAIL["PutResourcePolicy"] = (400, "AccessDeniedException")
    out = a.run("aws-close-secrets", RUN="yes", SECRETS="prod/api")
    assert out.code != 0 and "STILL OPEN" in out, out


# ---- objects that were overwritten or deleted
def test_objects_come_back(aws):
    s = aws.client("s3"); aws.values["AWS_BUCKET"] = "web"
    s.create_bucket(Bucket="web"); s.put_bucket_versioning(Bucket="web", VersioningConfiguration={"Status": "Enabled"})
    names = ["index.html", "a b/ü+&?%.js", "gone.txt", "same.txt", "sub/x.css"]
    for n in names:
        s.put_object(Bucket="web", Key=n, Body=b"good " + n.encode(), ContentType="text/x")
    time.sleep(2); since = utc(); time.sleep(1)
    for n in ("index.html", "a b/ü+&?%.js", "sub/x.css"):
        s.put_object(Bucket="web", Key=n, Body=b"owned"); s.put_object(Bucket="web", Key=n, Body=b"owned again")
    s.delete_object(Bucket="web", Key="gone.txt"); s.put_object(Bucket="web", Key="artex.html", Body=b"new")
    count = lambda: len(s.list_object_versions(Bucket="web")["Versions"])
    n = count()
    out = aws.run("aws-restore-objects", SINCE=since)
    assert out.code == 0 and count() == n and "4 objects" in out and "same.txt" not in out and "no older version, look at it yourself  artex.html" in out, out
    out = aws.run("aws-restore-objects", SINCE=since, PREFIX="sub/", RUN="yes")
    assert out.code == 0 and s.get_object(Bucket="web", Key="index.html")["Body"].read() == b"owned again", out
    out = aws.run("aws-restore-objects", SINCE=since, RUN="yes")
    assert out.code == 0, out
    for k in names:
        o = s.get_object(Bucket="web", Key=k)
        assert o["Body"].read() == b"good " + k.encode() and o["ContentType"] == "text/x"
    assert count() == n + 4 and s.get_object(Bucket="web", Key="artex.html")
    out = aws.run("aws-restore-objects", SINCE=since, RUN="yes")
    assert out.code == 0 and count() == n + 4, out


def test_objects_in_parts_and_versions_that_are_gone(aws):
    """A copy of an object that came in parts gets another ETag. A second run must still know it. What has no versions left can't be listed, and the script says so"""
    s = aws.client("s3"); aws.values["AWS_BUCKET"] = "web"
    s.create_bucket(Bucket="web"); s.put_bucket_versioning(Bucket="web", VersioningConfiguration={"Status": "Enabled"})
    u = s.create_multipart_upload(Bucket="web", Key="big")["UploadId"]
    part = s.upload_part(Bucket="web", Key="big", UploadId=u, PartNumber=1, Body=b"good")["ETag"]
    s.complete_multipart_upload(Bucket="web", Key="big", UploadId=u, MultipartUpload={"Parts": [{"PartNumber": 1, "ETag": part}]})
    v = s.put_object(Bucket="web", Key="lost", Body=b"x")["VersionId"]
    time.sleep(2); since = utc(); time.sleep(1)
    s.delete_object(Bucket="web", Key="lost", VersionId=v)
    out = aws.run("aws-restore-objects", SINCE=since)
    assert out.code == 0 and "Nothing to put back" in out and "versions were all deleted" in out, out
    s.put_object(Bucket="web", Key="big", Body=b"evil")
    out = aws.run("aws-restore-objects", SINCE=since, RUN="yes")
    top = s.get_object(Bucket="web", Key="big")
    assert out.code == 0 and top["Body"].read() == b"good" and top["VersionId"] in (aws.dir / "put-back-web.txt").read_text(), out
    out = aws.run("aws-restore-objects", SINCE=since, RUN="yes")
    assert out.code == 0 and out.changed == [] and "Nothing to put back" in out, out
    s.put_object(Bucket="web", Key="big", Body=b"evil")
    out = aws.run("aws-restore-objects", SINCE=since, RUN="yes")
    assert out.code == 0 and s.get_object(Bucket="web", Key="big")["Body"].read() == b"good", out


def test_objects_with_the_same_contents_and_another_redirect(aws):
    s = aws.client("s3"); aws.values["AWS_BUCKET"] = "web"
    s.create_bucket(Bucket="web"); s.put_bucket_versioning(Bucket="web", VersioningConfiguration={"Status": "Enabled"})
    for k in ("index.html", "gone"): s.put_object(Bucket="web", Key=k, Body=b"good")
    time.sleep(1.1); s.delete_object(Bucket="web", Key="gone")
    time.sleep(2); since = utc(); time.sleep(1)
    s.put_object(Bucket="web", Key="index.html", Body=b"good", WebsiteRedirectLocation="https://evil.example/")
    s.delete_object(Bucket="web", Key="gone")
    for run in ("no", "yes"):
        out = aws.run("aws-restore-objects", SINCE=since, RUN=run)
        assert out.code == 0 and out.changed == [] and "written again with the same contents" in out and "index.html" in out and "Nothing to put back" not in out and "  gone" not in out and "0 objects" in out, out


def test_objects_errors(aws):
    s = aws.client("s3"); s.create_bucket(Bucket="web"); aws.values["AWS_BUCKET"] = "web"
    out = aws.run("aws-restore-objects", RUN="yes")
    assert out.code != 0 and "never kept versions" in out, out
    for x in ({"SINCE": "yesterday"}, {"BUCKET": "none-such-b"}, {"ACCOUNT": "999999999999"}, {"RUN": "undo"}):
        assert aws.run("aws-restore-objects", **{"RUN": "yes", **x}).code != 0


# ---- Cognito
@pytest.fixture
def signup(aws):
    aws.idp, aws.idy = aws.client("cognito-idp"), aws.client("cognito-identity")
    aws.pool = aws.idp.create_user_pool(PoolName="customers", Policies={"PasswordPolicy": {"MinimumLength": 14, "RequireUppercase": True, "RequireLowercase": True, "RequireNumbers": True, "RequireSymbols": True, "TemporaryPasswordValidityDays": 3}},
        LambdaConfig={"PreSignUp": "arn:aws:lambda:us-east-1:123456789012:function:check"}, AutoVerifiedAttributes=["email"], MfaConfiguration="OPTIONAL", UserPoolTags={"team": "web"}, DeletionProtection="ACTIVE",
        AdminCreateUserConfig={"AllowAdminCreateUserOnly": False, "UnusedAccountValidityDays": 7, "InviteMessageTemplate": {"EmailSubject": "Welcome", "EmailMessage": "{username} {####}"}}, EmailConfiguration={"EmailSendingAccount": "COGNITO_DEFAULT", "ReplyToEmailAddress": "help@example.com"})["UserPool"]["Id"]
    aws.ident = aws.idy.create_identity_pool(IdentityPoolName="web", AllowUnauthenticatedIdentities=True, CognitoIdentityProviders=[{"ProviderName": f"cognito-idp.us-east-1.amazonaws.com/{aws.pool}", "ClientId": "abc", "ServerSideTokenCheck": True}])["IdentityPoolId"]
    aws.values["AWS_USER_POOL"] = aws.pool
    return aws


def pools(a):
    u = a.idp.describe_user_pool(UserPoolId=a.pool)["UserPool"]; g = a.idy.describe_identity_pool(IdentityPoolId=a.ident)
    u.pop("LastModifiedDate"); g.pop("ResponseMetadata")
    return u, g


def test_signup(signup):
    a = signup
    u, g = pools(a)
    out = a.run("aws-close-signup", IDENTITY_POOL=a.ident)
    assert out.code == 0 and out.changed == [] and "anyone can register" in out and "to anyone" in out and "would close both" in out and "NOT CLOSED" not in out, out
    for _ in range(2):
        out = a.run("aws-close-signup", IDENTITY_POOL=a.ident, RUN="yes")
        assert out.code == 0, out
        u2, g2 = pools(a)
        assert u2["AdminCreateUserConfig"].pop("AllowAdminCreateUserOnly") is True and g2.pop("AllowUnauthenticatedIdentities") is False
        u1 = json.loads(json.dumps(u, default=str)); u1["AdminCreateUserConfig"].pop("AllowAdminCreateUserOnly"); u1["AdminCreateUserConfig"].pop("UnusedAccountValidityDays", None)
        assert json.loads(json.dumps(u2, default=str)) == u1 and g2 == {k: v for k, v in g.items() if k != "AllowUnauthenticatedIdentities"}
    out = a.run("aws-close-signup", IDENTITY_POOL=a.ident, RUN="undo")
    u3, g3 = pools(a)
    assert out.code == 0 and u3["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"] is False and g3 == g, out


def test_signup_only_the_user_pool(signup):
    out = signup.run("aws-close-signup")
    assert out.code == 0 and "both" not in out and "NOT CLOSED" in out and "guests" in out, out
    out = signup.run("aws-close-signup", RUN="yes")
    assert out.code == 0 and pools(signup)[1]["AllowUnauthenticatedIdentities"] is True and "NOT CLOSED" in out and "Both" not in out, out


def test_signup_undo_without_the_identity_pool_says_that_guests_stay_out(signup):
    signup.run("aws-close-signup", RUN="yes", IDENTITY_POOL=signup.ident)
    out = signup.run("aws-close-signup", RUN="undo")
    assert out.code == 0 and "guests stay as they are" in out and "Open again" not in out and pools(signup)[1]["AllowUnauthenticatedIdentities"] is False, out


def test_signup_two_identity_pools(signup):
    a = signup
    b = a.idy.create_identity_pool(IdentityPoolName="second", AllowUnauthenticatedIdentities=True)["IdentityPoolId"]
    guests = lambda: [a.idy.describe_identity_pool(IdentityPoolId=i)["AllowUnauthenticatedIdentities"] for i in (a.ident, b)]
    for run, want in (("yes", False), ("undo", True)):
        for i in (a.ident, b):
            out = a.run("aws-close-signup", IDENTITY_POOL=i, RUN=run)
            assert out.code == 0, out
        assert guests() == [want] * 2 and pools(a)[0]["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"] is not want
    out = a.run("aws-close-signup", IDENTITY_POOL=b, RUN="undo")
    assert out.code != 0 and out.changed == [], out


def test_signup_says_so_when_another_setting_changed(signup, monkeypatch):
    from moto.cognitoidp.models import CognitoIdpUserPool as P
    was = P.update_extended_config
    monkeypatch.setattr(P, "update_extended_config", lambda self, c: was(self, {k: v for k, v in c.items() if k != "LambdaConfig"}))
    out = signup.run("aws-close-signup", RUN="yes")
    assert out.code != 0 and "LambdaConfig" in out, out


def test_signup_says_so_when_amazon_refuses_the_change(signup, monkeypatch):
    from moto.cognitoidp.models import CognitoIdpUserPool as P
    from moto.cognitoidp.exceptions import InvalidParameterException
    def refuse(self, c): raise InvalidParameterException("SMS configuration and Auto verification for phone_number are required")
    monkeypatch.setattr(P, "update_extended_config", refuse)
    out = signup.run("aws-close-signup", IDENTITY_POOL=signup.ident, RUN="yes")
    assert out.code != 0 and "FAILED: " + signup.pool in out and "sign-up is NOT as asked" in out and "Both are closed" not in out, out


def test_signup_errors(signup):
    for x in ({"USER_POOL": "us-east-1_none12345"}, {"IDENTITY_POOL": "us-east-1:00000000-0000-0000-0000-000000000000"}, {"ACCOUNT": "999999999999"}, {"RUN": "x"}, {"RUN": "undo"}):
        out = signup.run("aws-close-signup", **{"RUN": "yes", **x})
        assert out.code != 0 and out.changed == [], (x, out)
