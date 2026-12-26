"""A1, first step. What the stolen key was used for, and which other keys came out of it."""
import json, time, uuid
import aws_sim


def event(name, key, region="us-east-1", write=False, error=None, at=None, request=None, new_key=None, source="ec2.amazonaws.com", agent="artex-pentest/1.0", ip="198.51.100.24"):
    at = at or time.time() - 3600
    raw = {"eventTime": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(at)), "eventName": name, "eventSource": source, "awsRegion": region, "sourceIPAddress": ip, "userAgent": agent, "requestParameters": request, "readOnly": not write}
    if error:
        raw["errorCode"] = error
    if new_key:
        raw["responseElements"] = {"credentials": {"accessKeyId": new_key, "sessionToken": "SECRET"}, "assumedRoleUser": {"arn": "arn:aws:sts::123456789012:assumed-role/Admin/x"}}
    aws_sim.EVENTS.append({"id": str(uuid.uuid4()), "region": region, "EventName": name, "ReadOnly": str(not write).lower(), "AccessKeyId": key, "EventSource": source, "at": at, "raw": raw})


KEY, TEMP, NEXT = "AKIAEXAMPLEEXAMPLE01", "ASIAEXAMPLEEXAMPLE02", "ASIAEXAMPLEEXAMPLE03"


def artex(aws):
    """The order of events that Google described: look, probe with dry runs, take a role, start machines"""
    aws.values["AWS_KEY"] = KEY
    event("GetCallerIdentity", KEY, source="sts.amazonaws.com")
    event("RunInstances", KEY, write=True, error="Client.DryRunOperation")
    event("AssumeRole", KEY, new_key=TEMP, source="sts.amazonaws.com", request={"roleArn": "arn:aws:iam::123456789012:role/Admin"})
    event("CreateKeyPair", TEMP, region="eu-west-1", write=True, request={"keyName": "artex-key"})
    event("AssumeRole", TEMP, new_key=NEXT, source="sts.amazonaws.com", region="eu-west-1", request={"roleArn": "arn:aws:iam::123456789012:role/Backup"})
    event("RunInstances", NEXT, region="us-east-1", write=True, request={"instanceType": "t3.micro"})
    event("RunInstances", "AKIAEXAMPLESOMEONE99", write=True, request={"instanceType": "m5.large"})


def test_it_follows_the_key_into_the_roles_it_took(aws):
    artex(aws)
    out = aws.run("aws-trace-key", REGIONS="us-east-1 eu-west-1")
    assert out.code == 0 and out.changed == [], out
    for s in ("role/Admin", "role/Backup", TEMP, NEXT, "CreateKeyPair", "artex-key", "t3.micro", "artex-pentest/1.0", "198.51.100.24"):
        assert s in out, (s, out)
    assert "m5.large" not in out and "SECRET" not in out


def test_dry_runs_are_not_listed_as_things_that_were_made(aws):
    artex(aws)
    out = aws.run("aws-trace-key", REGIONS="us-east-1 eu-west-1")
    made = out.text.split("What it changed")[1].split("\n\n")[0]
    assert "DryRun" not in made and made.count("RunInstances") == 1, out


def test_more_than_one_page_of_events(aws):
    aws.values["AWS_KEY"] = KEY
    for i in range(130):
        event("GetSecretValue", KEY, source="secretsmanager.amazonaws.com", at=time.time() - 5000 + i, request={"secretId": f"s{i}"})
    out = aws.run("aws-trace-key", REGIONS="us-east-1")
    assert "130" in out, out
    assert len((aws.dir / f"trace-{KEY}.jsonl").read_text().splitlines()) == 130


def test_all_regions_when_none_are_named_and_events_out_of_the_window_are_left(aws):
    artex(aws)
    event("DeleteTrail", KEY, write=True, at=time.time() - 40 * 86400)
    out = aws.run("aws-trace-key", DAYS="30")
    assert "CreateKeyPair" in out and "DeleteTrail" not in out, out
    assert {c["region"] for c in out.calls if c["action"].endswith("LookupEvents")} >= {"us-east-1", "eu-west-1", "ap-southeast-2"}


def test_a_region_it_could_not_read_is_named(aws):
    artex(aws)
    aws_sim.FAIL["LookupEvents"] = (400, "AccessDeniedException")
    out = aws.run("aws-trace-key", REGIONS="us-east-1 eu-west-1")
    assert out.code != 0 and "NOT READ" in out and "us-east-1" in out, out


def test_nothing_found_does_not_read_as_all_clear(aws):
    aws.values["AWS_KEY"] = KEY
    out = aws.run("aws-trace-key", REGIONS="us-east-1")
    assert out.code == 0 and "No events" in out, out


def test_placeholder(aws):
    out = aws.run("aws-trace-key")
    assert out.code != 0, out


def test_it_says_whose_key_it_is_and_which_page_cuts_it(aws):
    """ASIA doesn't always mean a role. A user's own session starts with it too, and only cutting the user ends that"""
    aws.values["AWS_KEY"] = KEY
    who = lambda t, arn, **more: aws_sim.EVENTS[-1]["raw"].update(userIdentity={"type": t, "arn": arn, **more})
    event("GetSessionToken", KEY, new_key=TEMP, source="sts.amazonaws.com"); who("IAMUser", "arn:aws:iam::123456789012:user/shop")
    del aws_sim.EVENTS[-1]["raw"]["responseElements"]["assumedRoleUser"]
    event("GetFederationToken", TEMP, new_key=NEXT, source="sts.amazonaws.com"); who("IAMUser", "arn:aws:iam::123456789012:user/shop")
    event("ListBuckets", NEXT); who("FederatedUser", "arn:aws:sts::123456789012:federated-user/x", sessionContext={"sessionIssuer": {"type": "IAMUser", "arn": "arn:aws:iam::123456789012:user/shop"}})
    out = aws.run("aws-trace-key", REGIONS="us-east-1")
    whose = out.text.split("Whose they are")[1].split("\n\n")[0]
    assert out.code == 0 and whose.count("user/shop") == 3 and whose.count("cut the user") == 3 and "cut the role" not in whose and "null" not in out, out
    aws.values["AWS_KEY"] = "ASIAEXAMPLEEXAMPLE07"
    event("ListBuckets", "ASIAEXAMPLEEXAMPLE07"); who("AssumedRole", "arn:aws:sts::123456789012:assumed-role/web/i-1", sessionContext={"sessionIssuer": {"type": "Role", "arn": "arn:aws:iam::123456789012:role/web"}})
    out = aws.run("aws-trace-key", REGIONS="us-east-1")
    assert "role/web, cut the role" in out, out
