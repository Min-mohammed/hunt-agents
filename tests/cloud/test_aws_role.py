"""A2. A role: from the metadata of a machine, from a Terraform runner, from Cognito."""
import time
import aws_sim

ago = lambda s: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + s))


def web(aws):
    aws.values["AWS_ROLE"] = "web-role"
    return aws.role("web-role")


def test_practice_run(aws):
    web(aws)
    out = aws.run("aws-cut-role")
    assert out.code == 0 and out.changed == [] and "web-role" in out and "ec2.amazonaws.com" in out, out


def test_sessions_end_the_stolen_credentials_and_let_new_ones_in(aws):
    web(aws)
    assert aws.can(role="web-role", issued=ago(-60)) == "Allowed"
    out = aws.run("aws-cut-role", RUN="yes")
    assert out.code == 0, out
    assert aws.can(role="web-role", issued=ago(-60)) == "ExplicitlyDenied"
    assert aws.can(role="web-role", issued=ago(60)) == "Allowed"


def test_all_ends_new_ones_too(aws):
    web(aws)
    out = aws.run("aws-cut-role", RUN="yes", WHAT="all")
    assert out.code == 0, out
    assert aws.can(role="web-role", issued=ago(60)) == "ExplicitlyDenied"


def test_sessions_after_all_does_not_open_it_again(aws):
    web(aws)
    aws.run("aws-cut-role", RUN="yes", WHAT="all")
    aws.run("aws-cut-role", RUN="yes", WHAT="sessions")
    assert aws.can(role="web-role", issued=ago(60)) == "ExplicitlyDenied"


def test_a_second_cut_moves_the_time_forward(aws):
    web(aws)
    aws.run("aws-cut-role", RUN="yes")
    stolen_again = ago(31)      # the rule reaches half a minute ahead, as in Amazon's console
    time.sleep(3)
    assert aws.can(role="web-role", issued=stolen_again) == "Allowed"
    aws.run("aws-cut-role", RUN="yes")
    assert aws.can(role="web-role", issued=stolen_again) == "ExplicitlyDenied"


def test_undo_takes_away_only_what_it_added(aws):
    web(aws)
    aws.run("aws-cut-role", RUN="yes", WHAT="all")
    aws.run("aws-cut-role", RUN="yes")
    out = aws.run("aws-cut-role", RUN="undo", OLD="yes")
    assert out.code == 0 and aws.iam.list_role_policies(RoleName="web-role")["PolicyNames"] == ["work"], out
    assert aws.can(role="web-role", issued=ago(-60)) == "Allowed"
    out = aws.run("aws-cut-role", RUN="undo")
    assert out.code == 0 and out.changed == [], out


def test_roles_that_have_to_be_cut_somewhere_else(aws):
    aws.role("AWSReservedSSO_Admin_0123456789abcdef", path="/aws-reserved/sso.amazonaws.com/")
    aws.role("AWSServiceRoleForSupport", path="/aws-service-role/support.amazonaws.com/")
    for r, says in [("AWSReservedSSO_Admin_0123456789abcdef", "Identity Center"), ("AWSServiceRoleForSupport", "service"), ("not-there", "")]:
        out = aws.run("aws-cut-role", RUN="yes", ROLE=r)
        assert out.code != 0 and says in out and out.changed == [], out


def test_it_refuses_the_role_you_are_using(aws):
    arn = aws.role("Responder", trust=f"arn:aws:iam::123456789012:root")
    c = aws.client("sts").assume_role(RoleArn=arn, RoleSessionName="me")["Credentials"]
    aws.key, aws.secret, aws.token = c["AccessKeyId"], c["SecretAccessKey"], c["SessionToken"]
    out = aws.run("aws-cut-role", RUN="yes", ROLE="Responder")
    assert out.code != 0 and "you're using" in out and out.changed == [], out


def test_it_names_the_machines_that_hand_the_role_out_and_open_trust(aws):
    web(aws)
    aws.iam.create_instance_profile(InstanceProfileName="web-profile")
    aws.iam.add_role_to_instance_profile(InstanceProfileName="web-profile", RoleName="web-role")
    aws.role("partner", trust="arn:aws:iam::999999999999:root")
    assert "web-profile" in aws.run("aws-cut-role")
    assert "999999999999" in aws.run("aws-cut-role", ROLE="partner")


def test_a_full_role_is_reported(aws):
    web(aws)
    aws_sim.FAIL["PutRolePolicy"] = (409, "LimitExceeded")
    out = aws.run("aws-cut-role", RUN="yes")
    assert out.code != 0 and "is cut" not in out, out


def test_wrong_input(aws):
    web(aws)
    for s in ({"ACCOUNT": "999999999999"}, {"RUN": "x"}, {"WHAT": "x"}):
        out = aws.run("aws-cut-role", **{"RUN": "yes", **s})
        assert out.code != 0 and out.changed == [], out
