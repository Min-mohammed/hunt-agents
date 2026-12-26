"""A pretend AWS for the tests: moto, plus the calls that moto doesn't have and a list of every call that came in.
The official AWS CLI talks to it, and checks each request against Amazon's own API description before it leaves."""
import json, re, sys, threading
from datetime import datetime, timezone
from urllib.parse import parse_qs
from moto.core.responses import ActionResult
from moto.core.exceptions import ServiceException
from moto.ec2.responses import EC2Response
from moto.ec2.models import EC2Backend
from moto.ec2.models.elastic_network_interfaces import NetworkInterface
from moto.ec2.utils import filter_dict_attribute_mapping
from moto.iam.responses import IamResponse
from moto.cognitoidentity.responses import CognitoIdentityResponse
from moto.cloudtrail.responses import CloudTrailResponse
from moto.moto_server.werkzeug_app import DomainDispatcherApplication, create_backend_app
from moto.cognitoidp.models import CognitoIdpBackend
from moto.s3.responses import S3Response
from werkzeug.serving import make_server

CALLS, EVENTS, SPECIFIC, SHARING, DEFAULTS, FAIL, LAG = [], [], {}, {}, {}, {}, {}


def error(code, text):
    e = ServiceException(text)
    e.code = code
    return e


# ---- IAM: credentials that belong to one service, such as a Bedrock API key
def list_specific(self):
    name = self._get_param("UserName")
    all_users = self._get_bool_param("AllUsers", False)
    found = [c for c in SPECIFIC.values() if all_users or c["UserName"] == name]
    return ActionResult({"ServiceSpecificCredentials": found, "IsTruncated": False})


def update_specific(self):
    c = SPECIFIC.get(self._get_param("ServiceSpecificCredentialId"))
    if not c or c["UserName"] != self._get_param("UserName"):
        raise error("NoSuchEntity", "No such credential")
    c["Status"] = self._get_param("Status")
    return ActionResult({})


IamResponse.list_service_specific_credentials = list_specific
IamResponse.update_service_specific_credential = update_specific


# ---- EC2: public sharing of snapshots and images, and the account's metadata defaults
def sharing(kind, change=None):
    def call(self):
        at = (kind, self.region)
        if change is not None:
            state = self._get_param("State") if change else "unblocked"
            allowed = {"snapshot": ["block-all-sharing", "block-new-sharing", "unblocked"], "image": ["block-new-sharing", "unblocked"]}[kind]
            name = self._get_param("ImageBlockPublicAccessState") if kind == "image" and change else state
            if name not in allowed:
                raise error("InvalidParameterValue", f"{name}")
            SHARING[at] = name
            if kind == "image":
                LAG[at] = 1      # AWS goes on showing the old state for up to 10 minutes
        elif LAG.pop(at, 0):
            return ActionResult({"ImageBlockPublicAccessState": "unblocked"})
        field = "ImageBlockPublicAccessState" if kind == "image" else "State"
        return ActionResult({field: SHARING.get(at, "unblocked")})
    return call


EC2Response.get_snapshot_block_public_access_state = sharing("snapshot")
EC2Response.enable_snapshot_block_public_access = sharing("snapshot", True)
EC2Response.disable_snapshot_block_public_access = sharing("snapshot", False)
EC2Response.get_image_block_public_access_state = sharing("image")
EC2Response.enable_image_block_public_access = sharing("image", True)
EC2Response.disable_image_block_public_access = sharing("image", False)


# termination protection isn't possible for Spot machines
_attribute = EC2Response.modify_instance_attribute


def modify_attribute(self):
    i = self._get_param("InstanceId")
    if self._get_param("DisableApiTermination") is not None and getattr(self.ec2_backend.get_instance(i), "spot", False):
        raise error("UnsupportedOperation", "Not for Spot Instances")
    # moto takes this one without a word, and keeps the old value
    shutdown = (self.querystring.get("InstanceInitiatedShutdownBehavior.Value") or [None])[0]
    if shutdown:
        self.ec2_backend.get_instance(i).instance_initiated_shutdown_behavior = shutdown
        return ActionResult({})
    return _attribute(self)


EC2Response.modify_instance_attribute = modify_attribute


# an account with three regions, so that a test doesn't take minutes
EC2Response.describe_regions = lambda self: ActionResult({"Regions": [{"RegionName": r, "OptInStatus": "opt-in-not-required", "Endpoint": f"ec2.{r}.amazonaws.com"} for r in ("us-east-1", "eu-west-1", "ap-southeast-2")]})


def get_defaults(self):
    return ActionResult({"AccountLevel": DEFAULTS.get(self.region, {})})


def set_defaults(self):
    tokens = self._get_param("HttpTokens")
    if tokens == "no-preference":
        DEFAULTS.pop(self.region, None)
    elif tokens:
        DEFAULTS[self.region] = {"HttpTokens": tokens}
    return ActionResult({"Return": True})


EC2Response.get_instance_metadata_defaults = get_defaults
EC2Response.modify_instance_metadata_defaults = set_defaults


# moto goes on listing the groups a machine started with after an interface got others. AWS replaces them
_groups, _modify = NetworkInterface.group_set.fget, EC2Backend.modify_network_interface_attribute


def replace_groups(self, eni_id, group_ids, *a, **k):
    _modify(self, eni_id, group_ids, *a, **k)
    if group_ids:
        self.get_network_interface(eni_id).replaced = True


EC2Backend.modify_network_interface_attribute = replace_groups
NetworkInterface.group_set = property(lambda self: self._group_set if getattr(self, "replaced", False) else _groups(self))


filter_dict_attribute_mapping["metadata-options.http-tokens"] = "metadata_options.http_tokens"
filter_dict_attribute_mapping["metadata-options.http-endpoint"] = "metadata_options.http_endpoint"

# Amazon doesn't say whether this call keeps the second factors of a user pool. For the pools in this list it doesn't
MFA_RESET = []
_update_pool = CognitoIdpBackend.update_user_pool


def update_pool(self, user_pool_id, extended_config):
    _update_pool(self, user_pool_id, extended_config)
    if user_pool_id in MFA_RESET:
        self.describe_user_pool(user_pool_id).token_mfa_config = {"Enabled": False}


CognitoIdpBackend.update_user_pool = update_pool


CognitoIdentityResponse.get_identity_pool_roles = lambda self: json.dumps({"IdentityPoolId": self._get_param("IdentityPoolId"), "Roles": {"authenticated": "arn:aws:iam::123456789012:role/app"}})


# moto reads the rights on an object only from the headers. The command line sends them in the body
def put_object_acl(self):
    acl = self._acl_from_headers(self.headers) or self._acl_from_body()
    self.backend.put_object_acl(self.bucket_name, self.parse_key_name(), acl)
    return 200, {}, ""


S3Response.put_object_acl = put_object_acl


# ---- CloudTrail: the last 90 days of management events, 50 at a time, one filter per request
def lookup(self):
    p = json.loads(self.body)
    attrs = p.get("LookupAttributes", [])
    if len(attrs) > 1:
        raise error("InvalidLookupAttributesException", "Only one attribute")
    rows = [e for e in EVENTS if e["region"] == self.region and all(str(e.get(a["AttributeKey"])) == a["AttributeValue"] for a in attrs)]
    rows = [e for e in rows if p.get("StartTime", 0) <= e["at"] <= p.get("EndTime", 9e12)]
    rows.sort(key=lambda e: -e["at"])
    start = int(p.get("NextToken", 0))
    size = p.get("MaxResults", 50)
    out = {"Events": [{"EventId": e["id"], "EventName": e["EventName"], "ReadOnly": e["ReadOnly"], "AccessKeyId": e["AccessKeyId"], "EventTime": e["at"],
                       "EventSource": e["EventSource"], "Username": e.get("Username", ""), "Resources": [], "CloudTrailEvent": json.dumps(e["raw"])} for e in rows[start:start + size]]}
    if start + size < len(rows):
        out["NextToken"] = str(start + size)
    return json.dumps(out)


CloudTrailResponse.lookup_events = lookup


# ---- every call is written down, and a test can make one fail
class Record:
    def __init__(self, app):
        self.app = app

    def __call__(self, env, start):
        n = int(env.get("CONTENT_LENGTH") or 0)
        body = env["wsgi.input"].read(n)
        import io
        env["wsgi.input"] = io.BytesIO(body)
        auth = re.search(r"Credential=([^/]+)/\d+/([^/]+)/([^/]+)/", env.get("HTTP_AUTHORIZATION", ""))
        key, region, service = auth.groups() if auth else ("", "", "")
        target = env.get("HTTP_X_AMZ_TARGET", "")
        form = parse_qs(body.decode("latin1")) if "urlencoded" in env.get("CONTENT_TYPE", "") else {}
        action = target.split(".")[-1] or form.get("Action", [""])[0] or f"{env['REQUEST_METHOD']} {env['PATH_INFO']}?{env.get('QUERY_STRING', '')}"
        CALLS.append({"service": service, "action": action, "key": key, "region": region})
        if action in FAIL:
            status, code = FAIL[action]
            if target:
                start(f"{status} Error", [("Content-Type", "application/x-amz-json-1.1"), ("x-amzn-ErrorType", code)])
                return [json.dumps({"__type": code, "message": "made to fail by the test"}).encode()]
            start(f"{status} Error", [("Content-Type", "text/xml")])
            if service == "ec2":
                return [f"<Response><Errors><Error><Code>{code}</Code><Message>made to fail by the test</Message></Error></Errors><RequestID>1</RequestID></Response>".encode()]
            return [f"<ErrorResponse><Error><Code>{code}</Code><Message>made to fail by the test</Message></Error></ErrorResponse>".encode()]
        return self.app(env, start)


def serve(port=0):
    server = make_server("127.0.0.1", port, Record(DomainDispatcherApplication(create_backend_app)), threaded=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


READ = re.compile(r"^(Get|List|Describe|Lookup|GET |HEAD )")
def changes():
    return [f"{c['service']}:{c['action']}" for c in CALLS if not READ.match(c["action"])]
