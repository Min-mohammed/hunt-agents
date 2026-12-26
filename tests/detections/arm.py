"""Compares the import files for Microsoft Sentinel with Microsoft's published schema for analytics rules.

  pip install jsonschema
  curl -O https://raw.githubusercontent.com/Azure/azure-resource-manager-schemas/main/schemas/2024-09-01/Microsoft.SecurityInsights.json
  python3 tests/detections/arm.py Microsoft.SecurityInsights.json
"""
import json, os, re, sys
import jsonschema

HERE = os.path.dirname(os.path.abspath(__file__))
schema = json.load(open(sys.argv[1]))


def strict(node):
    """Microsoft's schema lets unknown fields pass. A typing error in a field name should not. Template expressions aren't used inside the rules."""
    if isinstance(node, list): return [strict(x) for x in node if not (isinstance(x, dict) and x.get('$ref', '').endswith('/definitions/expression'))]
    if not isinstance(node, dict): return node
    node = {k: strict(v) for k, v in node.items()}
    if node.get('type') == 'object' and node.get('properties') and 'additionalProperties' not in node: node['additionalProperties'] = False
    return node


check = jsonschema.Draft4Validator({'$ref': '#/definitions/ScheduledAlertRuleProperties', 'definitions': strict(schema['definitions'])})
bad, ids = 0, set()
for cloud in ('azure', 'aws', 'gcp'):
    rules = json.load(open(f'{HERE}/../../detections/sentinel-{cloud}.json'))['resources']
    for r in rules:
        errors = [e.message[:200] for e in check.iter_errors(r['properties'])]
        guid = re.search(r"/([0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12})'\)\]$", r['name'])
        if not guid or guid[1] in ids or guid[1] not in r['id']: errors.append('name')
        else: ids.add(guid[1])
        if r['kind'] != 'Scheduled' or r['properties']['enabled']: errors.append('kind or enabled')
        bad += bool(errors)
        if errors: print('FAIL', r['properties']['displayName'], errors)
    print(f'{cloud}: {len(rules)} rules compared')
broken = json.loads(json.dumps(rules[0]['properties'])) | {'severty': 'High', 'tactics': ['Nonsense']}
assert len(list(check.iter_errors(broken))) >= 2, 'the comparison lets mistakes pass'
sys.exit(bad > 0)
