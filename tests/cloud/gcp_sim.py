"""A pretend Google Cloud for the tests. The real gcloud talks to it.
Every request is checked against Google's own API descriptions (discovery documents): the address, the parameters and the fields of the body.
Every answer is checked the same way, so that this file can't invent fields that Google doesn't send.
Whether a caller gets through is worked out here from the roles, the way Google documents it. That part is ours, and not independent."""
import copy, fnmatch, hashlib, json, os, pathlib, re, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs, unquote

DOCS = pathlib.Path(os.environ.get("GOOGLE_DISCOVERY", "/home/claude/research"))
FILES = {"iam": ["iam-v1"], "cloudresourcemanager": ["cloudresourcemanager-v1", "cloudresourcemanager-v2", "cloudresourcemanager-v3"], "compute": ["compute-v1"], "storage": ["storage-v1"],
         "secretmanager": ["secretmanager-v1"], "apikeys": ["apikeys-v2"], "logging": ["logging-v2"], "iamcredentials": ["iamcredentials-v1"]}
PROJECT, NUMBER = "shop-prod", "111222333444"
ORG = "organizations/999"
STAMP = "2026-12-20T00:00:00Z"
now = lambda: time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())


class Api:
    def __init__(self, name):
        self.methods, self.schemas = [], {}
        for f in FILES[name]:
            d = json.loads((DOCS / f"{f}.json").read_text())
            common = d.get("parameters", {})
            def walk(r):
                for m in r.get("methods", {}).values():
                    raw = d.get("servicePath", "") + (m.get("flatPath") or m["path"])
                    if name == "storage":
                        raw = "storage/v1/" + m["path"]
                    rx = re.sub(r"\\\{\\?\+?(\w+)\\\}", lambda x: f"(?P<{x[1]}>[^/:]+)", re.escape(raw))
                    self.methods.append((m["httpMethod"], re.compile("^" + rx + "$"), m, {**common, **m.get("parameters", {})}, d["schemas"], raw))
                for c in r.get("resources", {}).values():
                    walk(c)
            walk(d)
        self.methods.sort(key=lambda m: m[5].count("{"))

    def find(self, verb, path):
        for v, rx, m, params, schemas, _ in self.methods:
            if v == verb and (hit := rx.match(path)):
                return m, {k: unquote(x) for k, x in hit.groupdict().items()}, params, schemas
        return None


def check(schemas, schema, value, where):
    """Unknown fields and wrong types, the way Google refuses them"""
    if value is None: return None      # Google reads null as "not given"
    if "$ref" in schema:
        schema = schemas[schema["$ref"]]
    t = schema.get("type")
    if t == "object" and "properties" in schema:
        if not isinstance(value, dict):
            return f"{where}: not an object"
        for k, v in value.items():
            if k not in schema["properties"]:
                return f"Unknown name \"{k}\" at '{where}'"
            if bad := check(schemas, schema["properties"][k], v, f"{where}.{k}"):
                return bad
    elif t == "array":
        if not isinstance(value, list):
            return f"{where}: not a list"
        for i, v in enumerate(value):
            if bad := check(schemas, schema["items"], v, f"{where}[{i}]"):
                return bad
    elif t == "string" and not isinstance(value, str):
        return f"{where}: not text"
    elif schema.get("format") == "byte" and not re.fullmatch(r"([A-Za-z0-9+/_-]{4})*([A-Za-z0-9+/_-]{2}==|[A-Za-z0-9+/_-]{3}=)?", value):
        return f"{where}: not base64"
    elif t == "boolean" and not isinstance(value, bool):
        return f"{where}: not true or false"
    elif t == "integer" and (isinstance(value, bool) or not isinstance(value, int)):
        return f"{where}: not a number"
    if "enum" in schema and value not in schema["enum"]:
        return f"{where}: {value} isn't allowed"


APIS = {k: Api(k) for k in FILES}


class Err(Exception):
    def __init__(self, code, status, text):
        self.code, self.status, self.text = code, status, text


missing = lambda t: Err(404, "NOT_FOUND", f"{t} was not found")
# what a few roles may do. Enough to see whether someone still gets in
ROLES = {"roles/owner": ["*"], "roles/editor": ["resourcemanager.projects.get", "compute.*", "storage.buckets.*", "iam.serviceAccounts.get", "iam.serviceAccounts.list", "secretmanager.secrets.*", "apikeys.*", "logging.*"], "roles/viewer": ["*.get", "*.list"],
         "roles/resourcemanager.projectIamAdmin": ["resourcemanager.projects.*"], "roles/secretmanager.secretAccessor": ["secretmanager.versions.access"], "roles/storage.objectViewer": ["storage.objects.*"],
         "roles/iam.serviceAccountTokenCreator": ["iam.serviceAccounts.getAccessToken"], "roles/compute.serviceAgent": ["compute.*"]}


class World:
    def __init__(self):
        self.calls, self.unknown, self.fail, self.wrong = [], [], {}, []
        self.ops = {}
        self.address = 100
        self.tokens = {}                      # token -> (member, key id or None)
        self.policies = {PROJECT: {"version": 1, "etag": "BwXhqDVu", "bindings": []}, ORG: {"version": 1, "etag": "BwXhqDVv", "bindings": []}}
        self.accounts, self.keys, self.sa_policies = {}, {}, {}
        self.vms, self.firewalls, self.disks, self.snapshots = {}, {}, {}, {}
        self.buckets, self.secrets, self.apikeys, self.logs, self.hmac = {}, {}, {}, [], {}
        self.masks = []
        self.projects = [PROJECT]             # what "gcloud projects list" shows
        self.used = set()                     # API keys that had traffic in the last 7 days
        self.project_metadata = {"ssh-keys": "eve:ssh-ed25519 AAAA eve"}
        self.unreachable = []                 # zones that Google can't reach. It still answers 200, with a warning in the list

    # ---- setting things up
    migs = property(lambda self: self.__dict__.setdefault("_migs", {}))      # which machines belong to which managed group

    def grant(self, member, role, on=PROJECT, condition=None):
        p = self.policies[on]
        for b in p["bindings"]:
            if b["role"] == role and b.get("condition") == condition:
                b["members"].append(member); return
        p["bindings"].append({"role": role, "members": [member], **({"condition": condition} if condition else {})})
        if condition:
            p["version"] = 3

    def account(self, name, *roles):
        email = f"{name}@{PROJECT}.iam.gserviceaccount.com"
        self.accounts[email] = {"name": f"projects/{PROJECT}/serviceAccounts/{email}", "projectId": PROJECT, "uniqueId": str(int(hashlib.md5(name.encode()).hexdigest()[:15], 16)), "email": email, "etag": "MDEwMjE5", "oauth2ClientId": "1"}
        self.keys[email] = {}
        self.sa_policies[email] = {"etag": "ACAB"}
        for r in roles:
            self.grant("serviceAccount:" + email, r)
        return email

    def sa_key(self, email, managed="USER_MANAGED", disabled=False):
        k = hashlib.sha1(uuid.uuid4().bytes).hexdigest()
        self.keys[email][k] = {"name": f"projects/{PROJECT}/serviceAccounts/{email}/keys/{k}", "keyType": managed, "validAfterTime": STAMP, "validBeforeTime": "9999-12-31T23:59:59Z", "keyAlgorithm": "KEY_ALG_RSA_2048", "keyOrigin": "GOOGLE_PROVIDED", **({"disabled": True} if disabled else {})}
        return k

    def vm(self, name, zone="us-central1-a", networks=("default",), account=None, tags=(), v6=False, disks=1, created_by=None, local_ssd=False, metadata=None):
        z = f"https://www.googleapis.com/compute/v1/projects/{PROJECT}/zones/{zone}"
        d = []
        for i in range(disks):
            dn = name if i == 0 else f"{name}-data{i}"
            self.disks[(zone, dn)] = {"kind": "compute#disk", "name": dn, "zone": z, "selfLink": f"{z}/disks/{dn}", "sizeGb": "10", "status": "READY"}
            d.append({"kind": "compute#attachedDisk", "type": "PERSISTENT", "mode": "READ_WRITE", "source": f"{z}/disks/{dn}", "deviceName": dn, "index": i, "boot": i == 0, "autoDelete": True})
        if local_ssd: d.append({"kind": "compute#attachedDisk", "type": "SCRATCH", "mode": "READ_WRITE", "interface": "NVME", "deviceName": "local-ssd-0", "index": disks, "boot": False, "autoDelete": True})
        self.vms[(zone, name)] = {"kind": "compute#instance", "id": "77", "name": name, "zone": z, "selfLink": f"{z}/instances/{name}", "status": "RUNNING", "creationTimestamp": STAMP, "machineType": f"{z}/machineTypes/e2-small",
            "tags": {"fingerprint": "42WmSpB8rSM=", **({"items": list(tags)} if tags else {})}, "metadata": {"kind": "compute#metadata", "fingerprint": "42WmSpB8rSM=", "items": ([{"key": "created-by", "value": created_by}] if created_by else []) + [{"key": k, "value": v} for k, v in (metadata or {}).items()]}, "deletionProtection": False, "disks": d,
            "networkInterfaces": [{"kind": "compute#networkInterface", "name": f"nic{i}", "network": n if "/" in n else f"https://www.googleapis.com/compute/v1/projects/{PROJECT}/global/networks/{n}", "networkIP": f"10.0.{i}.5", "stackType": "IPV4_IPV6" if v6 else "IPV4_ONLY", "accessConfigs": [{"kind": "compute#accessConfig", "type": "ONE_TO_ONE_NAT", "name": "External NAT", "natIP": "203.0.113.9"}] if i == 0 else []} for i, n in enumerate(networks)],
            "serviceAccounts": [{"email": account, "scopes": ["https://www.googleapis.com/auth/cloud-platform"]}] if account else []}

    # ---- who gets through
    def member(self, token):
        who, key = self.tokens.get(token, (None, None))
        if who and who.startswith("serviceAccount:"):
            a = self.accounts.get(who.split(":", 1)[1])
            if a and a.get("disabled"):
                return None
        return who

    def signs_in(self, email, key):
        """A new token from a downloaded key"""
        k = self.keys[email].get(key)
        if not k or k.get("disabled") or self.accounts[email].get("disabled"):
            return None
        t = uuid.uuid4().hex
        self.tokens[t] = ("serviceAccount:" + email, key)
        return t

    def may(self, token, permission):
        who = self.member(token)
        if not who:
            return False
        return any(who in b["members"] and any(fnmatch.fnmatch(permission, p) for p in ROLES.get(b["role"], [])) for p in self.policies.values() for b in p["bindings"])


W = World()
H = {}
def on(api, method, permission=None, change=False):
    def add(f):
        H[(api, method)] = (f, permission, change)
        return f
    return add


# ---- IAM
def sa(name):
    e = name.split("/serviceAccounts/")[-1].split("/")[0] if "/" in name else name
    if e not in W.accounts:
        raise Err(404, "NOT_FOUND", f"Unknown service account {e}")
    return e
@on("iam", "iam.projects.serviceAccounts.get", "iam.serviceAccounts.get")
def _(p, q, b): return {**W.accounts[sa(p["serviceAccountsId"])]}
@on("iam", "iam.projects.serviceAccounts.list", "iam.serviceAccounts.list")
def _(p, q, b): return {"accounts": list(W.accounts.values())}
@on("iam", "iam.projects.serviceAccounts.disable", "iam.serviceAccounts.disable", True)
def _(p, q, b): W.accounts[sa(p["serviceAccountsId"])]["disabled"] = True; return {}
@on("iam", "iam.projects.serviceAccounts.enable", "iam.serviceAccounts.enable", True)
def _(p, q, b): W.accounts[sa(p["serviceAccountsId"])].pop("disabled", None); return {}
@on("iam", "iam.projects.serviceAccounts.getIamPolicy", "iam.serviceAccounts.getIamPolicy")
def _(p, q, b): return W.sa_policies[sa(p["serviceAccountsId"])]
@on("iam", "iam.projects.serviceAccounts.keys.list", "iam.serviceAccountKeys.list")
def _(p, q, b): return {"keys": [k for k in W.keys[sa(p["serviceAccountsId"])].values() if not q.get("keyTypes") or k["keyType"] in q["keyTypes"]]}
def key(p):
    k = W.keys[sa(p["serviceAccountsId"])].get(p["keysId"])
    if not k: raise missing("Key")
    return k
@on("iam", "iam.projects.serviceAccounts.keys.disable", "iam.serviceAccountKeys.disable", True)
def _(p, q, b): key(p)["disabled"] = True; return {}
@on("iam", "iam.projects.serviceAccounts.keys.enable", "iam.serviceAccountKeys.enable", True)
def _(p, q, b): key(p).pop("disabled", None); return {}


# ---- Resource Manager
def project(x):
    if x not in (PROJECT, NUMBER): raise Err(403, "PERMISSION_DENIED", f"The caller does not have permission on {x}")
@on("cloudresourcemanager", "cloudresourcemanager.projects.get", "resourcemanager.projects.get")
def _(p, q, b): project(p["projectId"]); return {"projectNumber": NUMBER, "projectId": PROJECT, "lifecycleState": "ACTIVE", "name": "Shop", "createTime": STAMP, "parent": {"type": "organization", "id": "999"}}
@on("cloudresourcemanager", "cloudresourcemanager.projects.list", "resourcemanager.projects.get")
def _(p, q, b): return {"projects": [{"projectNumber": NUMBER, "projectId": x, "lifecycleState": "ACTIVE", "name": x, "createTime": STAMP} for x in W.projects]}
@on("cloudresourcemanager", "cloudresourcemanager.projects.getAncestry", "resourcemanager.projects.get")
def _(p, q, b): project(p["projectId"]); return {"ancestor": [{"resourceId": {"type": "project", "id": PROJECT}}, {"resourceId": {"type": "organization", "id": "999"}}]}
def get_policy(on, b):
    pol = copy.deepcopy(W.policies[on])
    if (b.get("options") or {}).get("requestedPolicyVersion", 1) < 3 and any("condition" in x for x in pol["bindings"]):
        for x in pol["bindings"]:
            if x.pop("condition", None): x["role"] += "_withcond_0123456789abcdef"
        pol["version"] = 1
    return pol
@on("cloudresourcemanager", "cloudresourcemanager.projects.getIamPolicy", "resourcemanager.projects.getIamPolicy")
def _(p, q, b): project(p["resource"]); return get_policy(PROJECT, b)
@on("cloudresourcemanager", "cloudresourcemanager.organizations.getIamPolicy", "resourcemanager.projects.getIamPolicy")
def _(p, q, b): return get_policy(ORG, b)
@on("cloudresourcemanager", "cloudresourcemanager.projects.setIamPolicy", "resourcemanager.projects.setIamPolicy", True)
def _(p, q, b):
    project(p["resource"]); new = b["policy"]; old = W.policies[PROJECT]
    if new.get("etag") and new["etag"] != old["etag"]: raise Err(409, "ABORTED", "There were concurrent policy changes")
    if any("condition" in x for x in new["bindings"]) and new.get("version") != 3: raise Err(400, "INVALID_ARGUMENT", "Conditions need policy version 3")
    if any(x["role"] == "roles/owner" and x["members"] for x in old["bindings"]) and not any(x["role"] == "roles/owner" and x["members"] for x in new["bindings"]):
        raise Err(400, "FAILED_PRECONDITION", "SOLO_MUST_INVITE_OWNERS: a project needs an owner")
    mask = (b.get("updateMask") or "bindings,etag").split(",")
    keep = {k: v for k, v in old.items() if k == "auditConfigs" and k not in mask}
    W.policies[PROJECT] = {**new, **keep, "etag": uuid.uuid4().hex[:8], "bindings": [x for x in new["bindings"] if x["members"]]}
    return W.policies[PROJECT]


# ---- Compute
def op(kind="zone", where="us-central1-a", target="", name=None):
    """An operation that is done at once. gcloud asks for it again by name, and reads from it what was changed"""
    if name:
        if name not in W.ops: raise missing("operation")
        return W.ops[name]
    name = f"operation-{len(W.ops) + 1}"
    base = f"https://www.googleapis.com/compute/v1/projects/{PROJECT}/"
    at = f"zones/{where}" if kind == "zone" else "global"
    W.ops[name] = {"kind": "compute#operation", "id": "5", "name": name, "operationType": "update", "status": "DONE", "progress": 100, "selfLink": f"{base}{at}/operations/{name}", "targetLink": target, **({"zone": base + at} if kind == "zone" else {})}
    return W.ops[name]
def vm(p):
    v = W.vms.get((p["zone"], p.get("instance") or p.get("resource")))
    if not v: raise missing("The resource 'instances'")
    return v
@on("compute", "compute.zoneOperations.get", "compute.zoneOperations.get")
def _(p, q, b): return op(name=p["operation"])
@on("compute", "compute.zoneOperations.wait", "compute.zoneOperations.get")
def _(p, q, b): return op(name=p["operation"])
@on("compute", "compute.globalOperations.wait", "compute.globalOperations.get")
def _(p, q, b): return op(name=p["operation"])
@on("compute", "compute.globalOperations.get", "compute.globalOperations.get")
def _(p, q, b): return op(name=p["operation"])
@on("compute", "compute.instances.get", "compute.instances.get")
def _(p, q, b): return vm(p)
@on("compute", "compute.instances.aggregatedList", "compute.instances.list")
def _(p, q, b):
    zones = {}
    for (z, _), v in W.vms.items(): zones.setdefault(f"zones/{z}", {"instances": []})["instances"].append(v)
    for z in W.unreachable: zones[f"zones/{z}"] = {"warning": {"code": "UNREACHABLE", "message": f"The zone 'projects/{PROJECT}/zones/{z}' is not reachable."}}
    return {"kind": "compute#instanceAggregatedList", "id": "1", "items": zones}
@on("compute", "compute.instances.setTags", "compute.instances.setTags", True)
def _(p, q, b):
    v = vm(p)
    if b.get("fingerprint") != v["tags"]["fingerprint"]: raise Err(412, "conditionNotMet", "fingerprint")
    v["tags"] = {"fingerprint": uuid.uuid4().hex[:8], **({"items": b["items"]} if b.get("items") else {})}
    return op(where=p["zone"], target=v["selfLink"])
@on("compute", "compute.instances.setDeletionProtection", "compute.instances.setDeletionProtection", True)
def _(p, q, b): v = vm(p); v["deletionProtection"] = q.get("deletionProtection", ["true"])[0].lower() == "true"; return op(where=p["zone"], target=v["selfLink"])
@on("compute", "compute.regionInstanceGroupManagers.listManagedInstances", "compute.instanceGroupManagers.get")
@on("compute", "compute.instanceGroupManagers.listManagedInstances", "compute.instanceGroupManagers.get")
def _(p, q, b):
    if p["instanceGroupManager"] not in W.migs: raise missing("instanceGroupManager")
    return {"managedInstances": [{"instance": next(v for (_, m), v in W.vms.items() if m == n)["selfLink"], "instanceStatus": "RUNNING", "currentAction": "NONE"} for n in W.migs[p["instanceGroupManager"]]]}
def turn(to, needs):
    def f(p, q, b):
        v = vm(p)
        if v["status"] not in needs: raise Err(400, "resourceNotReady", f"Instance is {v['status']}")
        # Google's description: "This property is required if the instance has any attached Local SSD disks"
        if to in ("TERMINATED", "SUSPENDED") and any(x["type"] == "SCRATCH" for x in v["disks"]) and "discardLocalSsd" not in q: raise Err(400, "invalid", "discardLocalSsd is required")
        v["status"] = to
        # A temporary public address is released, and the machine gets another one when it runs again. All addresses here are temporary
        for a in (a for n in v["networkInterfaces"] for a in n["accessConfigs"]):
            if to != "RUNNING": a.pop("natIP", None)
            else: W.address += 1; a["natIP"] = f"203.0.113.{W.address}"
        return op(where=p["zone"], target=v["selfLink"])
    return f
on("compute", "compute.instances.stop", "compute.instances.stop", True)(turn("TERMINATED", ["RUNNING", "SUSPENDED"]))
on("compute", "compute.instances.suspend", "compute.instances.suspend", True)(turn("SUSPENDED", ["RUNNING"]))
on("compute", "compute.instances.start", "compute.instances.start", True)(turn("RUNNING", ["TERMINATED"]))
on("compute", "compute.instances.resume", "compute.instances.resume", True)(turn("RUNNING", ["SUSPENDED"]))
@on("compute", "compute.disks.createSnapshot", "compute.disks.createSnapshot", True)
def _(p, q, b):
    d = W.disks.get((p["zone"], p["disk"]))
    if not d: raise missing("disk")
    if not re.fullmatch(r"[a-z]([-a-z0-9]{0,61}[a-z0-9])?", b["name"]): raise Err(400, "invalid", f"Invalid value for field 'resource.name': '{b['name']}'")
    if b["name"] in W.snapshots: raise Err(409, "alreadyExists", "exists")
    W.snapshots[b["name"]] = {"kind": "compute#snapshot", "name": b["name"], "sourceDisk": d["selfLink"], "status": "READY", "selfLink": f"https://www.googleapis.com/compute/v1/projects/{PROJECT}/global/snapshots/{b['name']}"}
    return op(where=p["zone"], target=d["selfLink"])
@on("compute", "compute.snapshots.get", "compute.snapshots.get")
def _(p, q, b):
    if p["snapshot"] not in W.snapshots: raise missing("snapshot")
    return W.snapshots[p["snapshot"]]
@on("compute", "compute.firewalls.get", "compute.firewalls.get")
def _(p, q, b):
    f = W.firewalls.get((p["project"], p["firewall"]))
    if not f: raise missing(f"The resource 'projects/{p['project']}/global/firewalls/{p['firewall']}'")
    return f
@on("compute", "compute.projects.get", "compute.projects.get")
def _(p, q, b): return {"kind": "compute#project", "name": PROJECT, "id": NUMBER, "commonInstanceMetadata": {"kind": "compute#metadata", "fingerprint": "42WmSpB8rSM=", "items": [{"key": k, "value": v} for k, v in W.project_metadata.items()]}}
@on("iam", "iam.projects.roles.list", "iam.roles.list")
def _(p, q, b): return {"roles": [{"name": f"projects/{PROJECT}/roles/helper", "title": "Helper", "stage": "GA", "etag": "BwX="}]}
@on("iam", "iam.projects.roles.get", "iam.roles.get")
def _(p, q, b):
    if p["rolesId"] != "helper": raise missing("role")
    return {"name": f"projects/{PROJECT}/roles/helper", "title": "Helper", "stage": "GA", "etag": "BwX=", "includedPermissions": ["storage.objects.get"]}      # the list leaves the permissions out
@on("compute", "compute.firewalls.list", "compute.firewalls.list")
def _(p, q, b): return {"kind": "compute#firewallList", "id": "x", "selfLink": f"https://www.googleapis.com/compute/v1/projects/{p['project']}/global/firewalls", "items": [f for (on, _), f in W.firewalls.items() if on == p["project"]]}
@on("compute", "compute.firewalls.insert", "compute.firewalls.create", True)
def _(p, q, b):
    if not re.fullmatch(r"[a-z]([-a-z0-9]{0,61}[a-z0-9])?", b["name"]): raise Err(400, "invalid", f"name {b['name']}")
    if (p["project"], b["name"]) in W.firewalls: raise Err(409, "alreadyExists", "exists")
    r = b.get("sourceRanges", []) + b.get("destinationRanges", [])
    if any(":" in x for x in r) and any("." in x for x in r): raise Err(400, "invalid", "one address family in a rule")
    if b.get("direction") == "EGRESS" and b.get("sourceRanges"): raise Err(400, "invalid", "sourceRanges on EGRESS")
    W.firewalls[(p["project"], b["name"])] = {"kind": "compute#firewall", "disabled": False, "selfLink": f"https://www.googleapis.com/compute/v1/projects/{p['project']}/global/firewalls/{b['name']}", **b}
    return op("global", target=W.firewalls[(p["project"], b["name"])]["selfLink"])


def reaches(name, direction, address="198.51.100.24", zone="us-central1-a"):
    """Would a new connection go through? The lowest priority number wins, and a refusal wins a tie"""
    import ipaddress
    v = W.vms[(zone, name)]
    if v["status"] != "RUNNING": return False
    ip = ipaddress.ip_address(address); result = []
    for n in v["networkInterfaces"]:
        best = (65536, direction == "EGRESS")
        for f in W.firewalls.values():
            if f["network"].split("/projects/")[-1] != n["network"].split("/projects/")[-1] or f.get("disabled") or f.get("direction", "INGRESS") != direction: continue
            if f.get("targetTags") and not set(f["targetTags"]) & set(v["tags"].get("items", [])): continue
            r = [ipaddress.ip_network(x) for x in f.get("sourceRanges" if direction == "INGRESS" else "destinationRanges", ["0.0.0.0/0"])]
            if not any(ip.version == x.version and ip in x for x in r): continue
            best = min(best, (f.get("priority", 1000), "allowed" in f))
        result.append(best[1])
    return any(result)


# ---- Storage
def bucket(p):
    if p["bucket"] not in W.buckets: raise missing("bucket")
    return W.buckets[p["bucket"]]
def new_bucket(name, state="inherited"):
    W.buckets[name] = {"kind": "storage#bucket", "id": name, "name": name, "projectNumber": NUMBER, "location": "US", "locationType": "multi-region", "storageClass": "STANDARD", "timeCreated": STAMP, "updated": STAMP, "metageneration": "1", "etag": "CAE=", "selfLink": f"https://www.googleapis.com/storage/v1/b/{name}",
        "labels": {"team": "web"}, "iamConfiguration": {"publicAccessPrevention": state, "uniformBucketLevelAccess": {"enabled": True, "lockedTime": "2027-03-20T00:00:00Z"}, "bucketPolicyOnly": {"enabled": True, "lockedTime": "2027-03-20T00:00:00Z"}}}
@on("storage", "storage.buckets.list", "storage.buckets.list")
def _(p, q, b): return {"kind": "storage#buckets", "items": list(W.buckets.values())}
@on("storage", "storage.buckets.get", "storage.buckets.get")
def _(p, q, b): return bucket(p)
@on("storage", "storage.buckets.patch", "storage.buckets.update", True)
def _(p, q, b):
    k = bucket(p)
    def merge(a, c):
        for x, y in c.items():
            if y is None: a.pop(x, None)
            elif isinstance(y, dict) and isinstance(a.get(x), dict): merge(a[x], y)
            else: a[x] = y
    merge(k, b); return k


# ---- Secret Manager
def hmac(p):
    k = W.hmac.get(p["accessId"])
    if not k: raise missing("HMAC key")
    return k
@on("storage", "storage.projects.hmacKeys.list", "storage.hmacKeys.list")
def _(p, q, b): return {"kind": "storage#hmacKeysMetadata", "items": list(W.hmac.values())}
@on("storage", "storage.projects.hmacKeys.get", "storage.hmacKeys.get")
def _(p, q, b): return hmac(p)
@on("storage", "storage.projects.hmacKeys.update", "storage.hmacKeys.update", True)
def _(p, q, b): hmac(p)["state"] = b["state"]; return hmac(p)
@on("iamcredentials", "iamcredentials.projects.serviceAccounts.generateAccessToken", "iam.serviceAccounts.getAccessToken")
def _(p, q, b):
    e = sa(p["serviceAccountsId"]); t = "ya29." + uuid.uuid4().hex; W.tokens[t] = ("serviceAccount:" + e, None)
    return {"accessToken": t, "expireTime": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + 3600))}
@on("storage", "storage.buckets.getIamPolicy", "storage.buckets.getIamPolicy")
def _(p, q, b): bucket(p); return {"kind": "storage#policy", "resourceId": f"projects/_/buckets/{p['bucket']}", "version": 1, "etag": "CAE=", "bindings": [{"role": "roles/storage.objectViewer", "members": ["allUsers"]}]}
def secret(name, *states):
    W.secrets[name] = {str(i + 1): {"name": f"projects/{NUMBER}/secrets/{name}/versions/{i + 1}", "createTime": STAMP, "state": s, "etag": f'"{i}"', "replicationStatus": {"automatic": {}}} for i, s in enumerate(states)}
def versions(p):
    if p["secretsId"] not in W.secrets: raise missing(f"Secret [{p['secretsId']}]")
    return W.secrets[p["secretsId"]]
@on("secretmanager", "secretmanager.projects.secrets.list", "secretmanager.secrets.list")
def _(p, q, b): return {"secrets": [{"name": f"projects/{NUMBER}/secrets/{n}", "createTime": STAMP, "replication": {"automatic": {}}, "etag": '"1"'} for n in W.secrets], "totalSize": len(W.secrets)}
@on("secretmanager", "secretmanager.projects.secrets.versions.list", "secretmanager.versions.list")
def _(p, q, b):
    v = list(versions(p).values()); f = (q.get("filter") or [""])[0].lower()
    if f: v = [x for x in v if x["state"].lower() in f]
    return {"versions": v, "totalSize": len(v)}
def set_state(to):
    def f(p, q, b):
        v = versions(p).get(p["versionsId"])
        if not v: raise missing("version")
        if v["state"] == "DESTROYED": raise Err(400, "FAILED_PRECONDITION", "destroyed")
        v["state"] = to; return v
    return f
on("secretmanager", "secretmanager.projects.secrets.versions.disable", "secretmanager.versions.disable", True)(set_state("DISABLED"))
on("secretmanager", "secretmanager.projects.secrets.versions.enable", "secretmanager.versions.enable", True)(set_state("ENABLED"))
@on("secretmanager", "secretmanager.projects.secrets.versions.access", "secretmanager.versions.access")
def _(p, q, b):
    v = versions(p).get(p["versionsId"])
    if v["state"] != "ENABLED": raise Err(400, "FAILED_PRECONDITION", f"is in {v['state']} state")
    return {"name": v["name"], "payload": {"data": "eA=="}}


# ---- API keys
def api_key(name, target=None, account=None, used=False):
    u = str(uuid.uuid4())
    if used: W.used.add(u)
    W.apikeys[u] = {"name": f"projects/{NUMBER}/locations/global/keys/{u}", "uid": str(uuid.uuid4()), "displayName": name, "createTime": STAMP, "updateTime": STAMP, "etag": 'W/"x"', **({"restrictions": {"apiTargets": [{"service": target}]}} if target else {}), **({"serviceAccountEmail": account} if account else {})}
    return u
def akey(p):
    if p["keysId"] not in W.apikeys: raise missing("key")
    return W.apikeys[p["keysId"]]
def unused(p, q):
    # Google's description of CHECK: "If the key has usage in the last 7 days, the request returns a FAILED_PRECONDITION error". Unset means SKIP
    if q.get("checkExistingUsage") == ["CHECK"] and p["keysId"] in W.used: raise Err(400, "FAILED_PRECONDITION", "The key was used in the last 7 days")
@on("apikeys", "apikeys.projects.locations.keys.get", "apikeys.keys.get")
def _(p, q, b): return akey(p)
@on("apikeys", "apikeys.projects.locations.keys.patch", "apikeys.keys.update", True)
def _(p, q, b):
    k = akey(p); unused(p, q); W.masks.append(q["updateMask"][0]); k["restrictions"] = b["restrictions"]
    return {"name": "operations/akmf.3", "done": True, "response": {"@type": "type.googleapis.com/google.api.apikeys.v2.Key", **k}}
@on("apikeys", "apikeys.projects.locations.keys.list", "apikeys.keys.list")
def _(p, q, b): return {"keys": [k for k in W.apikeys.values() if "deleteTime" not in k or q.get("showDeleted", ["false"])[0].lower() == "true"]}
@on("apikeys", "apikeys.projects.locations.keys.delete", "apikeys.keys.delete", True)
def _(p, q, b):
    k = akey(p); unused(p, q); k["deleteTime"] = now(); return {"name": "operations/akmf.1", "done": True, "response": {"@type": "type.googleapis.com/google.api.apikeys.v2.Key", **k}}
@on("apikeys", "apikeys.projects.locations.keys.undelete", "apikeys.keys.undelete", True)
def _(p, q, b): k = akey(p); k.pop("deleteTime", None); return {"name": "operations/akmf.2", "done": True, "response": {"@type": "type.googleapis.com/google.api.apikeys.v2.Key", **k}}
@on("apikeys", "apikeys.operations.get", "apikeys.keys.get")
def _(p, q, b): return {"name": "operations/" + p["operationsId"], "done": True, "response": {}}


# ---- Logging
@on("logging", "logging.entries.list", "logging.logEntries.list")
def _(p, q, b):
    if b.get("resourceNames") != [f"projects/{PROJECT}"]: raise Err(403, "PERMISSION_DENIED", "wrong project")
    f = b.get("filter", "")
    who = set(re.findall(r'principalEmail\s*=\s*"([^"]+)"', f)); since = (re.findall(r'timestamp\s*>=\s*"([^"]+)"', f) or [""])[0]
    def of(e):
        a = e["protoPayload"]["authenticationInfo"]
        return {a.get("principalEmail")} | {d["firstPartyPrincipal"]["principalEmail"] for d in a.get("serviceAccountDelegationInfo", [])}
    tests = re.findall(r'protoPayload\.([\w.]+)=~"([^"]+)"', f)      # field=~"pattern", one or the other
    def value(e, path):
        v = e["protoPayload"]
        for k in path.split("."): v = (v or {}).get(k)
        return v or ""
    rows = [e for e in W.logs if (any(re.search(r, value(e, k)) for k, r in tests) if tests else of(e) & who) and e["timestamp"] >= since]
    rows.sort(key=lambda e: e["timestamp"], reverse="desc" in b.get("orderBy", ""))
    at, n = int(b.get("pageToken") or 0), min(b.get("pageSize") or 50, 50)
    return {"entries": rows[at:at + n], **({"nextPageToken": str(at + n)} if at + n < len(rows) else {})}

@on("logging", "logging.projects.sinks.list", "logging.sinks.list")
def _(p, q, b): return {"sinks": [{"name": "_Default", "destination": f"logging.googleapis.com/projects/{PROJECT}/locations/global/buckets/_Default"}]}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def send(self, code, body):
        d = json.dumps(body).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(d))); self.end_headers(); self.wfile.write(d)
    def do(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        u = urlsplit(self.path); q = parse_qs(u.query, keep_blank_values=True)
        api, path = u.path.lstrip("/").split("/", 1)
        try:
            hit = APIS[api].find(self.command, path) if api in APIS else None
            if not hit:
                W.unknown.append(f"{self.command} {self.path}"); raise Err(404, "NOT_FOUND", "no such method in Google's description")
            m, p, params, schemas = hit
            body = json.loads(raw) if raw else {}
            for k in q:
                if k not in params: W.wrong.append(f"{m['id']} parameter {k}"); raise Err(400, "INVALID_ARGUMENT", f"Unknown name {k}")
            if "request" in m and (bad := check(schemas, m["request"], body, "body")): W.wrong.append(f"{m['id']}: {bad}"); raise Err(400, "INVALID_ARGUMENT", bad)
            known = H.get((api, m["id"]))
            if not known: W.unknown.append(m["id"]); raise Err(501, "UNIMPLEMENTED", m["id"])
            f, permission, change = known
            W.calls.append((m["id"], p, change))
            token = self.headers.get("Authorization", "").removeprefix("Bearer ")
            if not W.member(token): raise Err(401, "UNAUTHENTICATED", "Request had invalid authentication credentials")
            if not W.may(token, permission): raise Err(403, "PERMISSION_DENIED", f"Permission '{permission}' denied")
            if m["id"] in W.fail: raise Err(*W.fail[m["id"]], "made to fail by the test")
            r = f(p, q, body)
            if "response" in m and (bad := check(schemas, m["response"], r, "answer")): W.wrong.append(f"{m['id']} answer: {bad}")
            self.send(200, r)
        except Err as e:
            self.send(e.code, {"error": {"code": e.code, "message": e.text, "status": e.status, "errors": [{"message": e.text, "domain": "global", "reason": e.status}]}})
        except Exception as e:
            W.wrong.append(repr(e)); self.send(500, {"error": {"code": 500, "message": repr(e), "status": "INTERNAL"}})
    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do


def serve():
    s = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s
