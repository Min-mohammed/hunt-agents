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


def test_undo_after_all_refuses_sessions_that_were_taken_during_the_cut(aws):
    """The deny on a role doesn't stop anyone from taking it. Those sessions wait for the undo"""
    web(aws)
    aws.run("aws-cut-role", RUN="yes", WHAT="all")
    time.sleep(3)
    taken = ago(29)      # after the first rule's time, which reaches half a minute ahead
    late = lambda: aws.can(role="web-role", issued=taken)
    doc = aws.iam.get_role_policy(RoleName="web-role", PolicyName="IR-Contain-Sessions")["PolicyDocument"]
    assert doc["Statement"][0]["Condition"]["DateLessThan"]["aws:TokenIssueTime"] <= taken and late() == "ExplicitlyDenied"
    out = aws.run("aws-cut-role", RUN="undo")
    assert out.code == 0 and late() == "ExplicitlyDenied" and aws.can(role="web-role", issued=ago(60)) == "Allowed", out


def test_undo_stays_closed_when_the_rule_can_not_be_moved(aws):
    web(aws)
    aws.run("aws-cut-role", RUN="yes", WHAT="all")
    aws_sim.FAIL["PutRolePolicy"] = (409, "LimitExceeded")
    out = aws.run("aws-cut-role", RUN="undo")
    assert out.code != 0 and "NOT OPENED" in out and aws.can(role="web-role", issued=ago(60)) == "ExplicitlyDenied", out


def test_a_long_sign_in_is_waited_for(aws, monkeypatch):
    """Sessions of 'aws login' can last 90 days"""
    from moto.iam.models import Role
    web(aws)
    monkeypatch.setattr(Role, "max_signin_session_duration", 7776000, raising=False)
    aws.run("aws-cut-role", RUN="yes")
    out = aws.run("aws-cut-role", RUN="undo")
    assert out.code == 0 and ago(90 * 86400)[:10] in out, out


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


def refuse(aws, words, nth):
    """An aws in front of the real one that refuses one call: the nth with these words in it"""
    import os, shutil
    b = aws.dir / "refuse"; b.mkdir()
    (b / "n").write_text("0")
    (b / "aws").write_text(f'''#!/bin/bash
if [[ "$*" == *"{words}"* ]]; then
  n=$(( $(cat "{b}/n") + 1 )); echo $n > "{b}/n"
  [ $n != {nth} ] || {{ echo "An error occurred (Throttling): Rate exceeded" >&2; exit 254; }}
fi
exec {shutil.which("aws")} "$@"
''')
    (b / "aws").chmod(0o755)
    env = aws.env
    aws.env = lambda: {**env(), "PATH": f"{b}:{os.environ['PATH']}"}


def test_undo_never_opens_the_role_when_a_read_fails(aws):
    """A refused call must not pass for 'the rule isn't there'. Whichever read fails, sessions taken during the cut stay out"""
    web(aws)
    aws.run("aws-cut-role", RUN="yes", WHAT="all")
    time.sleep(3)
    taken = ago(29)
    env = aws.env
    for nth in (1, 2):
        refuse(aws, "iam list-role-policies", nth)
        out = aws.run("aws-cut-role", RUN="undo")
        assert aws.can(role="web-role", issued=taken) == "ExplicitlyDenied", (nth, out)
        if nth == 1:
            assert out.code != 0 and "NOT OPENED" in out and "Neither" not in out and out.changed == [], out
        aws.env = env
        (aws.dir / "refuse").rename(aws.dir / f"refuse{nth}")


def test_undo_says_to_wait_for_the_half_minute(aws):
    web(aws)
    aws.run("aws-cut-role", RUN="yes", WHAT="all")
    out = aws.run("aws-cut-role", RUN="undo")
    assert out.code == 0 and "New sessions work" not in out and "Wait half a minute" in out, out


def test_a_sign_in_without_a_setting_counts_as_12_hours(aws):
    web(aws)
    aws.run("aws-cut-role", RUN="yes")
    out = aws.run("aws-cut-role", RUN="undo")
    assert out.code == 0 and any(ago(12 * 3600 + s)[:16] in out for s in range(-120, 60, 20)), out
