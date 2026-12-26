"""A1. A stolen access key: what ARTEX starts from in nearly half of the AWS cases."""
import aws_sim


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
    out = aws.run("aws-cut-key", RUN="undo", NAME="shop")
    assert out.code == 0 and aws.can(user="shop", key=k["AccessKeyId"]) == "Allowed", out
