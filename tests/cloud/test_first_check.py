"""The first check: somebody who has no suspect pastes it, fills in nothing, and reads the answer."""
import json, time
import aws_sim
from test_aws_trace import event

ME = "arn:aws:iam::123456789012:user/"


def section(out, n):
    return out.text.split(f"\n{n}. ")[1].split("\n\n")[0]


def iam(name, request, who="mallory", **k):
    event(name, "AKIAEXAMPLEEXAMPLE09", write=True, source="iam.amazonaws.com", request=request, **k)
    aws_sim.EVENTS[-1]["raw"]["userIdentity"] = {"type": "IAMUser", "arn": ME + who, "userName": who}


def test_a_quiet_account(aws):
    aws.user("shop")
    out = aws.run("aws-first-check")
    assert out.code == 0 and out.changed == [], out
    assert "nothing" in section(out, 1) and "Nothing carries the name" in out and "no proof" in out and "FOUND" not in out and "NOT READ" not in out, out


def test_it_finds_the_name_in_agents_sessions_and_things(aws):
    aws.user("artex-i8831-verify")
    aws.role("artx-8478-check")
    aws.client("ec2").create_key_pair(KeyName="ARTX-key")
    event("GetCallerIdentity", "AKIAEXAMPLEEXAMPLE01", region="eu-west-1", source="sts.amazonaws.com", agent="Mozilla/5.0 ARTeX")
    iam("CreateUser", {"userName": "artex-i8831-verify"}, agent="aws-cli/2.31")
    event("RunInstances", "ASIAEXAMPLEEXAMPLE02", write=True, agent="aws-cli/2.31")
    aws_sim.EVENTS[-1]["raw"]["userIdentity"] = {"type": "AssumedRole", "arn": "arn:aws:sts::123456789012:assumed-role/Admin/artex-session"}
    event("GetCallerIdentity", "AKIAEXAMPLEEXAMPLE03", source="sts.amazonaws.com", agent="norma/0.9")
    out = aws.run("aws-first-check")
    s = section(out, 1)
    assert out.code == 0 and out.changed == [], out
    for w in ("user artex-i8831-verify", "role artx-8478-check", "key pair ARTX-key", "GetCallerIdentity", "Mozilla/5.0 ARTeX", "CreateUser", "assumed-role/Admin/artex-session", "norma/0.9"):
        assert w in s, (w, out)
    assert "first 15 minutes" in out and "Nothing carries" not in out, out


def test_words_that_only_contain_the_letters_dont_count(aws):
    for n in ("cortex-xdr", "vartex", "smartx1"):
        aws.user(n)
    event("GetCallerIdentity", "AKIAEXAMPLEEXAMPLE01", source="sts.amazonaws.com", agent="cortex-xsoar/6.1")
    assert "FOUND" not in aws.run("aws-first-check")


def test_new_ways_in_come_with_who_and_from_where(aws):
    iam("CreateAccessKey", {"userName": "backup"}, ip="203.0.113.9", agent="aws-cli/2.31")
    iam("AttachUserPolicy", {"userName": "backup", "policyArn": "arn:aws:iam::aws:policy/AdministratorAccess"}, agent="aws-cli/2.31")
    iam("CreateUser", {"userName": "refused"}, error="AccessDenied", agent="aws-cli/2.31")
    event("StopLogging", "AKIAEXAMPLEEXAMPLE09", region="ap-southeast-2", write=True, source="cloudtrail.amazonaws.com", request={"name": "main-trail"}, agent="aws-cli/2.31")
    for i in range(3):
        event("RunInstances", "AKIAEXAMPLEEXAMPLE09", write=True, error="Client.DryRunOperation", at=time.time() - 900 + i, agent="aws-cli/2.31")
    out = aws.run("aws-first-check", REGIONS="us-east-1 ap-southeast-2")
    assert "CreateAccessKey backup  by arn:aws:iam::123456789012:user/mallory  from 203.0.113.9" in section(out, 2), out
    assert "refused" not in section(out, 2), out
    assert "AttachUserPolicy backup, AdministratorAccess" in section(out, 3), out
    assert "StopLogging main-trail" in section(out, 4), out
    assert "3 x RunInstances" in section(out, 5) and "all refused" in section(out, 5), out


def test_what_couldnt_be_read_is_said(aws):
    aws_sim.FAIL["LookupEvents"] = (400, "AccessDeniedException")
    out = aws.run("aws-first-check", REGIONS="us-east-1")
    assert out.code == 1 and "NOT READ" in out and "CreateUser in us-east-1" in out and "AccessDenied" in out, out


def test_more_events_than_it_reads(aws):
    for i in range(520):
        event("GetCallerIdentity", "AKIAEXAMPLEEXAMPLE01", source="sts.amazonaws.com", at=time.time() - 5000 + i, agent="terraform")
    out = aws.run("aws-first-check", REGIONS="us-east-1")
    assert out.code == 1 and "older than the newest 500" in out, out


def test_nothing_older_than_asked_and_a_file_to_keep(aws):
    iam("CreateUser", {"userName": "old"}, at=time.time() - 40 * 86400)
    iam("CreateUser", {"userName": "new"})
    out = aws.run("aws-first-check", REGIONS="us-east-1")
    assert "CreateUser new" in out and "CreateUser old" not in out, out
    assert len((aws.dir / "first-check-123456789012.jsonl").read_text().splitlines()) == 1


def test_pasted_into_a_window_it_leaves_it_open(aws):
    out = aws.paste("aws-first-check", REGIONS="us-east-1")
    assert "still-42-here" in out and "5. WHO STARTED MACHINES" in out, out
