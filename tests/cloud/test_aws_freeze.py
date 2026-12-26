"""A3. Freeze a whole account from above, where an administrator inside it can't take it back."""
import json, pytest
import aws_sim

KEEP = "arn:aws:iam::{}:role/Responder"


@pytest.fixture
def org(aws):
    o = aws.client("organizations")
    o.create_organization(FeatureSet="ALL")
    member = o.create_account(AccountName="prod", Email="prod@example.com")["CreateAccountStatus"]["AccountId"]
    o.enable_policy_type(RootId=o.list_roots()["Roots"][0]["Id"], PolicyType="SERVICE_CONTROL_POLICY")
    aws.values |= {"AWS_ACCOUNT": member, "AWS_RESPONDER_ROLE": KEEP.format(member)}
    aws.org, aws.member = o, member
    return aws


def scps(aws):
    return [json.loads(aws.org.describe_policy(PolicyId=p["Id"])["Policy"]["Content"]) for p in aws.org.list_policies_for_target(TargetId=aws.member, Filter="SERVICE_CONTROL_POLICY")["Policies"] if p["Name"].startswith("IR-")]


def test_practice_run(org):
    out = org.run("aws-freeze-account")
    assert out.code == 0 and out.changed == [] and "prod" in out and "IRContain" in out, out


def test_an_administrator_in_the_account_is_refused_and_you_are_not(org):
    out = org.run("aws-freeze-account", RUN="yes")
    assert out.code == 0, out
    org.role("Admin"); org.role("Responder")
    me = {"aws:PrincipalArn": KEEP.format(org.member)}
    for a, r in (("ec2:RunInstances", "arn:aws:ec2:us-east-1:123456789012:instance/*"), ("iam:CreateUser", "arn:aws:iam::123456789012:user/artex"), ("s3:ListAllMyBuckets", "*")):
        assert org.can(a, r, role="Admin", issued="2026-12-26T00:00:00Z") == "Allowed"
        assert org.can(a, r, role="Admin", issued="2026-12-26T00:00:00Z", scps=scps(org)) == "ExplicitlyDenied"
    # the simulated principal lives in 123456789012, so the policy is compared with that account's number
    mine = json.loads(json.dumps(scps(org)).replace(org.member, "123456789012"))
    assert org.can(role="Responder", issued="2026-12-26T00:00:00Z", scps=mine) == "Allowed"
    assert org.can(role="Admin", issued="2026-12-26T00:00:00Z", scps=mine) == "ExplicitlyDenied"


def test_models_only(org):
    out = org.run("aws-freeze-account", RUN="yes", WHAT="models")
    assert out.code == 0, out
    org.role("App")
    s = dict(role="App", issued="2026-12-26T00:00:00Z", scps=scps(org))
    assert org.can("bedrock:InvokeModel", "arn:aws:bedrock:us-east-1::foundation-model/x", **s) == "ExplicitlyDenied"
    assert org.can("sagemaker:InvokeEndpoint", "arn:aws:sagemaker:us-east-1:123456789012:endpoint/x", **s) == "ExplicitlyDenied"
    # Claude Platform on AWS has rights of its own. One for each way to call a model, and one for its API keys
    for a in ("CreateInference", "CreateBatchInference", "CallWithBearerToken"):
        r = "*" if a == "CallWithBearerToken" else "arn:aws:aws-external-anthropic:us-east-1:123456789012:workspace/x"
        assert org.can("aws-external-anthropic:" + a, r, **{**s, "scps": []}) == "Allowed"
        assert org.can("aws-external-anthropic:" + a, r, **s) == "ExplicitlyDenied"
    for a in ("InvokeGlobalInferenceGateway", "InvokeGlobalInferenceGatewayWithResponseStream", "InvokeEndpointAsync"):
        assert "sagemaker:Invoke*" in json.dumps(scps(org)) and org.can("sagemaker:" + a, "*", **s) != "Allowed"
    assert org.can(**s) == "Allowed"


def test_twice_then_undo(org):
    org.run("aws-freeze-account", RUN="yes")
    out = org.run("aws-freeze-account", RUN="yes")
    assert "about 11 minutes. Run this once more after 15" in out, out
    assert out.code == 0 and len(scps(org)) == 1, out
    out = org.run("aws-freeze-account", RUN="undo")
    assert out.code == 0 and scps(org) == [], out
    assert not [p for p in org.org.list_policies(Filter="SERVICE_CONTROL_POLICY")["Policies"] if p["Name"].startswith("IR-")]
    out = org.run("aws-freeze-account", RUN="undo")
    assert out.code != 0 and out.changed == [], out


def test_wrong_input(org):
    m = org.member
    for s, says in [({"ACCOUNT": "123456789012", "KEEP": KEEP.format("123456789012")}, "management account"), ({"ACCOUNT": "999999999999", "KEEP": KEEP.format("999999999999")}, ""), ({"KEEP": KEEP.format("999999999999")}, "KEEP"),
                    ({"KEEP": f"arn:aws:iam::{m}:role/*"}, "KEEP"), ({"KEEP": f"arn:aws:iam::{m}:user/me"}, "KEEP"), ({"WHAT": "some"}, "WHAT")]:
        out = org.run("aws-freeze-account", **{"RUN": "yes", **s})
        assert out.code != 0 and says in out and out.changed == [], (s, out)


def test_policies_off(aws):
    o = aws.client("organizations")
    o.create_organization(FeatureSet="ALL")
    m = o.create_account(AccountName="prod", Email="prod@example.com")["CreateAccountStatus"]["AccountId"]
    aws.values |= {"AWS_ACCOUNT": m, "AWS_RESPONDER_ROLE": KEEP.format(m)}
    out = aws.run("aws-freeze-account", RUN="yes")
    assert out.code != 0 and "are off" in out and out.changed == [], out


def test_no_organization(aws):
    aws.values["AWS_RESPONDER_ROLE"] = KEEP.format("123456789012")
    out = aws.run("aws-freeze-account", RUN="yes")
    assert out.code != 0 and out.changed == [], out


def test_five_policies_already(org):
    aws_sim.FAIL["AttachPolicy"] = (400, "ConstraintViolationException")
    out = org.run("aws-freeze-account", RUN="yes")
    assert out.code != 0 and "is attached" not in out, out
