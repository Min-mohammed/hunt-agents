"""A1. A stolen access key: what ARTEX starts from in nearly half of the AWS cases."""
import aws_sim
from test_aws_role import ago


def stolen(aws):
    k = aws.user("deploy-bot")
    second = aws.iam.create_access_key(UserName="deploy-bot")["AccessKey"]
    aws_sim.SPECIFIC["ACCAEXAMPLEEXAMPLE001"] = {"UserName": "deploy-bot", "ServiceSpecificCredentialId": "ACCAEXAMPLEEXAMPLE001", "ServiceName": "bedrock.amazonaws.com", "Status": "Active", "CreateDate": "2026-12-01T00:00:00Z", "ServiceUserName": "x"}
    aws.values["AWS_KEY"] = k["AccessKeyId"]
    return k["AccessKeyId"], second["AccessKeyId"]


def status(aws):
    return {k["AccessKeyId"]: k["Status"] for k in aws.iam.list_access_keys(UserName="deploy-bot")["AccessKeyMetadata"]}


def test_practice_run_changes_nothing_and_names_the_user(aws):
    key, _ = stolen(aws)
    out = aws.run("aws-cut-key")
    assert out.code == 0 and "deploy-bot" in out and key in out, out
    assert out.changed == []
    assert aws.can(user="deploy-bot", key=key) == "Allowed"


def test_the_key_and_everything_else_of_that_user_stops(aws):
    key, second = stolen(aws)
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code == 0, out
    assert set(status(aws).values()) == {"Inactive"}
    assert aws_sim.SPECIFIC["ACCAEXAMPLEEXAMPLE001"]["Status"] == "Inactive"
    assert aws.can(user="deploy-bot", key=key) == "key refused"
    # a session that was made from the key earlier has the user's rights, and so it loses them too
    for a in ("s3:ListAllMyBuckets", "iam:CreateAccessKey", "sts:AssumeRole", "bedrock:InvokeModel"):
        assert aws.can(a, "*" if a.startswith("s3") else {"iam": "arn:aws:iam::123456789012:user/deploy-bot", "sts": "arn:aws:iam::123456789012:role/x", "bedrock": "arn:aws:bedrock:us-east-1::foundation-model/x"}[a.split(":")[0]], user="deploy-bot") == "ExplicitlyDenied"
    assert aws.can(user="ir-admin") == "Allowed"


def test_a_second_run_keeps_the_first_record(aws):
    key, second = stolen(aws)
    aws.iam.update_access_key(UserName="deploy-bot", AccessKeyId=second, Status="Inactive")
    aws.run("aws-cut-key", RUN="yes")
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code == 0, out
    aws.run("aws-cut-key", RUN="undo")
    assert status(aws)[second] == "Inactive", "it was off before the incident, so undo leaves it off"


def test_undo_gives_the_user_back_but_never_the_stolen_key(aws):
    key, second = stolen(aws)
    aws.run("aws-cut-key", RUN="yes")
    out = aws.run("aws-cut-key", RUN="undo")
    assert out.code == 0, out
    assert status(aws) == {key: "Inactive", second: "Active"}
    assert aws_sim.SPECIFIC["ACCAEXAMPLEEXAMPLE001"]["Status"] == "Active"
    assert aws.can(user="deploy-bot", key=second) == "Allowed"


def test_wrong_input_changes_nothing(aws):
    key, _ = stolen(aws)
    for settings, says in [({"ACCOUNT": "999999999999"}, "999999999999"), ({"KEY": "ASIAEXAMPLEEXAMPLE12"}, "role"), ({"KEY": "AKIAEXAMPLENOTTHERE1"}, ""), ({"RUN": "undo"}, "deploy-bot"), ({"RUN": "maybe"}, "RUN")]:
        out = aws.run("aws-cut-key", **{"RUN": "yes", **settings})
        assert out.code != 0 and says in out and out.changed == [], (settings, out)


def test_unfilled_placeholders_stop_it(aws):
    stolen(aws)
    aws.values.clear()
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code != 0 and out.changed == [], out


def test_it_refuses_your_own_key(aws):
    aws.values["AWS_KEY"] = aws.key
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code != 0 and "your own" in out and out.changed == [], out


def test_the_keys_go_off_even_if_the_deny_is_refused(aws):
    stolen(aws)
    aws_sim.FAIL["PutUserPolicy"] = (409, "LimitExceeded")
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code != 0 and set(status(aws).values()) == {"Inactive"} and "FAILED" in out, out


def test_a_key_that_would_not_go_off_is_reported(aws):
    stolen(aws)
    aws_sim.FAIL["UpdateAccessKey"] = (500, "ServiceFailure")
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code != 0 and "STILL ON" in out, out


def test_pasted_into_a_terminal(aws):
    stolen(aws)
    out = aws.paste("aws-cut-key", RUN="yes")
    assert set(status(aws).values()) == {"Inactive"} and "still-42-here" in out, out
    out = aws.paste("aws-cut-key", RUN="yes", ACCOUNT="999999999999")
    assert "still-42-here" in out, "an error must not close the window"


def test_a_user_by_name_when_only_a_session_key_is_known(aws):
    k = aws.user("shop")
    aws.values["AWS_KEY"] = "ASIAEXAMPLEEXAMPLE12"
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code != 0 and "NAME" in out and out.changed == [], out
    out = aws.run("aws-cut-key", RUN="yes", NAME="nobody")
    assert out.code != 0 and out.changed == [], out
    out = aws.run("aws-cut-key", RUN="yes", NAME="shop")
    assert out.code == 0 and aws.can(user="shop", key=k["AccessKeyId"]) == "key refused" and aws.can(user="shop") == "ExplicitlyDenied", out
    # the session was made with one of the user's keys, so undo doesn't bring them back unasked
    out = aws.run("aws-cut-key", RUN="undo", NAME="shop")
    assert out.code != 0 and "ALSO_OFF" in out and out.changed == [], out
    out = aws.run("aws-cut-key", RUN="undo", NAME="shop", ALSO_OFF=k["AccessKeyId"])
    assert out.code == 0 and "stays off" not in out and aws.can(user="shop", key=k["AccessKeyId"]) == "key refused", out


def test_a_session_that_came_from_the_password(aws):
    k = aws.user("shop")
    aws.values["AWS_KEY"] = "ASIAEXAMPLEEXAMPLE12"
    aws.run("aws-cut-key", RUN="yes", NAME="shop")
    out = aws.run("aws-cut-key", RUN="undo", NAME="shop", ALSO_OFF="none")
    assert out.code == 0 and aws.can(user="shop", key=k["AccessKeyId"]) == "Allowed", out


def test_undo_keeps_stolen_sessions_out(aws):
    """A session from GetSessionToken lives for up to 36 hours, whatever happens to the key it was made with"""
    key, second = stolen(aws)
    aws.run("aws-cut-key", RUN="yes")
    out = aws.run("aws-cut-key", RUN="undo")
    assert out.code == 0 and "36 hours" in out, out
    session = lambda s: aws.can(user="deploy-bot", context={"aws:TokenIssueTime": ago(s)})
    assert session(-3600) == "ExplicitlyDenied" and session(60) == "Allowed" and aws.can(user="deploy-bot", key=second) == "Allowed"
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code == 0 and session(60) == "ExplicitlyDenied", "the next cut denies everything again"


def test_the_rule_that_undo_leaves_does_not_pass_for_a_cut(aws, monkeypatch):
    from moto.iam.models import IAMBackend
    stolen(aws)
    aws.run("aws-cut-key", RUN="yes"); aws.run("aws-cut-key", RUN="undo")
    monkeypatch.setattr(IAMBackend, "put_user_policy", lambda *a, **k: None)
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code != 0 and "is cut off" not in out, out


def test_undo_that_can_not_keep_the_sessions_out_leaves_the_user_denied(aws):
    stolen(aws)
    aws.run("aws-cut-key", RUN="yes")
    aws_sim.FAIL["PutUserPolicy"] = (409, "LimitExceeded")
    out = aws.run("aws-cut-key", RUN="undo")
    assert out.code != 0 and "is back" not in out and aws.can(user="deploy-bot") == "ExplicitlyDenied", out
    aws_sim.FAIL.clear()
    assert aws.run("aws-cut-key", RUN="undo").code == 0


def test_a_password_and_an_ssh_key_are_shown_and_undo_asks_about_them(aws):
    stolen(aws)
    aws.iam.create_login_profile(UserName="deploy-bot", Password="x-Y-1-abcdefgh")
    ssh = aws.iam.upload_ssh_public_key(UserName="deploy-bot", SSHPublicKeyBody="ssh-rsa AAAA")["SSHPublicKey"]["SSHPublicKeyId"]
    out = aws.run("aws-cut-key")
    assert out.code == 0 and "console password" in out and ssh in out and "didn't say" not in out, out
    assert aws.run("aws-cut-key", RUN="yes").code == 0
    aws.iam.delete_login_profile(UserName="deploy-bot"); aws.iam.delete_ssh_public_key(UserName="deploy-bot", SSHPublicKeyId=ssh)
    out = aws.run("aws-cut-key", RUN="undo")
    assert out.code != 0 and "aws login" in out and "CHECKED" in out and out.changed == [], "a sign-in session can outlive the password"
    out = aws.run("aws-cut-key", RUN="undo", CHECKED="yes")
    assert out.code == 0, out


def test_a_password_that_can_not_be_read_does_not_stop_the_cut(aws):
    stolen(aws)
    aws_sim.FAIL["GetLoginProfile"] = aws_sim.FAIL["ListSSHPublicKeys"] = (403, "AccessDenied")
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code == 0 and "password? AWS didn't say" in out and set(status(aws).values()) == {"Inactive"}, out


def test_undo_goes_on_when_a_credential_was_deleted(aws):
    """People delete keys while they clean up. That must not keep undo from finishing"""
    key, second = stolen(aws)
    aws.run("aws-cut-key", RUN="yes")
    aws.iam.delete_access_key(UserName="deploy-bot", AccessKeyId=second)
    del aws_sim.SPECIFIC["ACCAEXAMPLEEXAMPLE001"]
    out = aws.run("aws-cut-key", RUN="undo")
    assert out.code == 0 and f"{second} has been deleted" in out and "ACCAEXAMPLEEXAMPLE001 has been deleted" in out and "is back" in out, out
    assert status(aws) == {key: "Inactive"}


def test_undo_that_fails_says_the_user_may_be_open(aws):
    stolen(aws)
    aws.run("aws-cut-key", RUN="yes")
    aws_sim.FAIL["UpdateAccessKey"] = (500, "ServiceFailure")
    out = aws.run("aws-cut-key", RUN="undo")
    assert out.code != 0 and "may be open again already" in out, out


def test_a_second_cut_in_another_folder_makes_no_false_record(aws):
    key, second = stolen(aws)
    first = aws.dir
    aws.run("aws-cut-key", RUN="yes")
    aws.dir = first / "other"; aws.dir.mkdir()
    out = aws.run("aws-cut-key", RUN="yes")
    assert out.code == 0 and "isn't in this folder" in out and "The record for undo is" not in out and list(aws.dir.glob("before-user-*")) == [], out
    out = aws.run("aws-cut-key", RUN="undo")
    assert out.code != 0 and out.changed == [], out
    aws.dir = first
    out = aws.run("aws-cut-key", RUN="undo")
    assert out.code == 0 and status(aws)[second] == "Active", out
