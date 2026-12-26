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
    assert ran.code != 0 or name in ("aws-require-imdsv2", "aws-close-public", "gcp-strip-roles", "gcp-close-buckets", "gcp-close-secrets", "gcp-cut-api-keys", "aws-save-state", "gcp-save-state"), ran
    out = paste(fill(name, {}, cloud.values), cloud.dir, {**cloud.env(), "PS1": "", "PS2": ""})
    assert "still-42-here" in out
    for bad in ("syntax error", "event not found", "command not found", "unexpected"):
        assert bad not in out, out
    said = [l for l in ran.text.splitlines() if re.match(r"STOPPED|Practice|There is nothing|Copy the folder", l)]
    assert said and all(l in out for l in said), (said, out)


def test_the_short_commands_on_the_pages(aws):
    """The few lines on the pages that aren't files"""
    import subprocess
    aws.role("Responder")
    pool = aws.client("cognito-identity").create_identity_pool(IdentityPoolName="web", AllowUnauthenticatedIdentities=True)["IdentityPoolId"]
    n = 0
    for page in sorted((ROOT / "content").glob("4[56]*.md")):
        for info, text in re.findall(r"(?ms)^```bash ([^\n]*)\n(.*?)^```$", page.read_text()):
            if "file=" in info: continue
            text = text.replace("{{AWS_REGION}}", "us-east-1").replace("NAME", "Responder").replace("-pool-id ID", "-pool-id " + pool)
            p = subprocess.run(["bash", "-ec", text], env=aws.env(), capture_output=True, text=True)
            assert p.returncode == 0, (page.name, p.stderr)
            n += 1
    assert n == 2
