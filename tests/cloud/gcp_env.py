import json, os, pathlib, subprocess, sys, urllib.request
import pytest
import gcp_sim
from conftest import Out, fill

server = gcp_sim.serve()
URL = f"http://127.0.0.1:{server.server_port}"
ME = "ir@example.com"
OVER = {"IAM": "iam/", "CLOUDRESOURCEMANAGER": "cloudresourcemanager/", "COMPUTE": "compute/compute/v1/", "STORAGE": "storage/storage/v1/", "SECRETMANAGER": "secretmanager/", "APIKEYS": "apikeys/", "LOGGING": "logging/", "IAMCREDENTIALS": "iamcredentials/"}


class Google:
    def __init__(self, tmp):
        self.w = gcp_sim.W = sys.modules["gcp_sim"].W = gcp_sim.World()
        self.dir = tmp
        self.values = {"GCP_PROJECT": gcp_sim.PROJECT, "GCP_ZONE": "us-central1-a"}
        self.w.tokens["mine"] = (f"user:{ME}", None)
        self.w.grant(f"user:{ME}", "roles/owner")

    def env(self):
        return {"PATH": os.environ["PATH"], "HOME": str(self.dir), "CLOUDSDK_CONFIG": str(self.dir / ".gcloud"), "CLOUDSDK_CORE_ACCOUNT": ME, "CLOUDSDK_AUTH_ACCESS_TOKEN": "mine", "CLOUDSDK_CORE_DISABLE_USAGE_REPORTING": "1", "NO_PROXY": "*",
             **{f"CLOUDSDK_API_ENDPOINT_OVERRIDES_{k}": f"{URL}/{v}" for k, v in OVER.items()}}

    def run(self, name, **settings):
        del self.w.calls[:]
        e = self.env()
        out = Out(subprocess.run(["bash", "-c", fill(name, settings, self.values)], cwd=self.dir, env=e, capture_output=True, text=True, timeout=170))
        out.changed = [c[0] for c in self.w.calls if c[2]]
        assert not self.w.unknown and not self.w.wrong, (self.w.unknown, self.w.wrong, out)
        return out

    def http(self, token, verb, path, body=None):
        """What the attacker does: a plain request with a token, without gcloud"""
        r = urllib.request.Request(f"{URL}/{path}", method=verb, data=json.dumps(body).encode() if body is not None else None, headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
        try:
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(r) as x:
                return x.status
        except urllib.error.HTTPError as x:
            return x.code


@pytest.fixture
def gcp(tmp_path):
    return Google(tmp_path)
