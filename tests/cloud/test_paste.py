"""Every script, pasted into an open terminal the way people use CloudShell and Cloud Shell. It must read the same there, and leave the window open."""
import pathlib, re
import pytest
from conftest import ROOT, paste, fill
from gcp_env import gcp

SCRIPTS = sorted(p.stem for p in (ROOT / "shell").glob("*.sh"))


@pytest.mark.parametrize("name", SCRIPTS)
def test_paste(name, aws, gcp):
    cloud = aws if name.startswith("aws") else gcp
    ran = cloud.run(name)
    assert ran.code != 0 or name.endswith("-first-check") or name in ("aws-require-imdsv2", "aws-close-public", "gcp-strip-roles", "gcp-close-buckets", "gcp-close-secrets", "gcp-cut-api-keys", "aws-save-state", "gcp-save-state"), ran
    out = paste(fill(name, {}, cloud.values), cloud.dir, {**cloud.env(), "PS1": "", "PS2": ""})
    assert "still-42-here" in out
    for bad in ("syntax error", "event not found", "command not found", "unexpected"):
        assert bad not in out, out
    said = [l for l in ran.text.splitlines() if re.match(r"STOPPED|Practice|There is nothing|Copy the folder|(Nothing|Something) (here )?carries", l)]
    assert said and all(l in out for l in said), (said, out)


def test_the_short_commands_on_the_pages(aws):
    """The few lines on the pages that aren't files"""
    import subprocess
    aws.role("Responder")
    pool = aws.client("cognito-identity").create_identity_pool(IdentityPoolName="web", AllowUnauthenticatedIdentities=True)["IdentityPoolId"]
    idp = aws.client("cognito-idp")
    users = idp.create_user_pool(PoolName="app")["UserPool"]["Id"]
    idp.create_group(GroupName="staff", UserPoolId=users, RoleArn="arn:aws:iam::123456789012:role/Responder")
    idp.admin_create_user(UserPoolId=users, Username="someone")
    n, said = 0, ""
    for page in sorted((ROOT / "content").glob("4[56]*.md")):
        for info, text in re.findall(r"(?ms)^```bash ([^\n]*)\n(.*?)^```$", page.read_text()):
            if "file=" in info: continue
            text = text.replace("{{AWS_REGION}}", "us-east-1").replace("{{AWS_USER_POOL}}", users).replace("2026-12-24", "2020-01-01").replace("NAME", "Responder").replace("-pool-id ID", "-pool-id " + pool)
            p = subprocess.run(["bash", "-ec", text], env=aws.env(), capture_output=True, text=True)
            assert p.returncode == 0, (page.name, p.stderr)
            n += 1; said += p.stdout
    assert n == 4 and "staff\tarn:aws:iam::123456789012:role/Responder" in said and "someone" in said, said
