"""The first check for Google Cloud. Nothing to fill in, and every project that the reader can see."""
import gcp_sim
from gcp_env import gcp  # noqa: F401
from test_first_check import section
from test_gcp import entry, P


def test_a_quiet_project(gcp):
    gcp.w.account("shop")
    entry("dana@example.com", "storage.buckets.list", write=False)
    out = gcp.run("gcp-first-check")
    assert out.code == 0 and out.changed == [], out
    assert "nothing" in section(out, 1) and "Nothing carries the name" in out and "no proof" in out and "FOUND" not in out and "NOT READ" not in out, out


def test_it_finds_the_name_in_agents_accounts_and_things(gcp):
    gcp.w.account("artexprobe")
    entry("dana@example.com", "storage.buckets.list", write=False, agent="artex-pentest/1.0")
    entry("dana@example.com", "v1.compute.instances.insert", what=f"projects/{P}/zones/z/instances/artex-probe-12345")
    entry("dana@example.com", "storage.buckets.get", write=False, agent="norma/0.9")
    entry(f"artx-1@{P}.iam.gserviceaccount.com", "SetIamPolicy")
    out = gcp.run("gcp-first-check"); s = section(out, 1)
    assert out.code == 0 and out.changed == [], out
    for w in ("service account artexprobe@", "artex-pentest/1.0", "artex-probe-12345", "by artx-1@", "norma/0.9"):
        assert w in s, (w, out)
    assert "first 15 minutes" in out, out


def test_words_that_only_contain_the_letters_dont_count(gcp):
    gcp.w.account("cortex-xdr")
    entry("dana@example.com", "SetIamPolicy", agent="vertex-ai/2 enorma/1")
    assert "FOUND" not in gcp.run("gcp-first-check")


def test_new_ways_in_rights_and_logging(gcp):
    entry("mallory@example.com", "google.iam.admin.v1.CreateServiceAccountKey", what="projects/-/serviceAccounts/deployer@x")
    entry("mallory@example.com", "google.iam.admin.v1.CreateServiceAccount", error="no", what="projects/x")
    entry("mallory@example.com", "SetIamPolicy", what=f"projects/{P}")
    gcp.w.logs[-1]["protoPayload"]["serviceData"] = {"@type": "type.googleapis.com/google.iam.v1.logging.AuditData", "policyDelta": {"bindingDeltas": [{"action": "ADD", "role": "roles/owner", "member": "user:mallory@example.com"}, {"action": "REMOVE", "role": "roles/viewer", "member": "user:b@example.com"}]}}
    entry("mallory@example.com", "google.logging.v2.ConfigServiceV2.DeleteSink", what=f"projects/{P}/sinks/siem")
    for i in range(3): entry("mallory@example.com", "v1.compute.instances.setMetadata", what="instances/vm")
    entry("dana@example.com", "google.iam.admin.v1.CreateServiceAccountKey", at=50 * 86400, what="old")
    out = gcp.run("gcp-first-check")
    assert "CreateServiceAccountKey deployer@x  by mallory@example.com  from 198.51.100.24" in section(out, 2) and "old" not in section(out, 2) and "CreateServiceAccount " not in section(out, 2), out
    assert "roles/owner to user:mallory@example.com" in section(out, 3) and "roles/viewer" not in section(out, 3), out
    assert "DeleteSink siem" in section(out, 4) and "3 x setMetadata" in section(out, 5), out


def test_what_couldnt_be_read_is_said(gcp):
    gcp.w.fail["logging.entries.list"] = (403, "PERMISSION_DENIED")
    out = gcp.run("gcp-first-check"); assert out.code == 1 and "NOT READ" in out and f"the log of {P}" in out, out


def test_a_project_without_rights_doesnt_stop_the_others(gcp):
    gcp.w.projects = ["sys-123", P, "closed"]
    entry("dana@example.com", "storage.buckets.list", write=False, agent="artex-pentest/1.0")
    out = gcp.run("gcp-first-check")
    assert "FOUND" in out and "the log of closed" in out and "sys-123" not in out and out.code == 1, out


def test_no_project_at_all(gcp):
    gcp.w.projects = []
    out = gcp.run("gcp-first-check"); assert out.code == 1 and "STOPPED" in out, out
