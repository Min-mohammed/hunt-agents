# Tests for the AWS and Google Cloud scripts

They run every file in `shell/` with the real `aws` and `gcloud` programs. The clouds are simulated. No account is needed, and nothing leaves the computer.

- **AWS** is [moto](https://github.com/getmoto/moto), with the calls it lacks added in `aws_sim.py`. Whether the attacker still gets in is worked out by a program that isn't ours, [iam-simulate](https://github.com/cloud-copilot/iam-simulate), from the policies that the script left behind.
- **Google Cloud** is `gcp_sim.py`. It checks each request and each answer against Google's own API descriptions. Whether a token still opens something is worked out in that file, the way Google documents it.

What this can't show: how long a real cloud takes, its limits and quotas, and behaviour that its documentation doesn't mention.

```bash
python3 -m venv venv && venv/bin/pip install 'moto[all,server]==5.2.7' boto3 pytest pytest-xdist shellcheck-py
npm install --prefix ~/iam-tools @cloud-copilot/iam-simulate
export IAM_SIMULATE=~/iam-tools GOOGLE_DISCOVERY=~/google-apis      # one JSON file for each API, such as iam-v1.json
echo '127.0.0.1 123456789012.localhost' | sudo tee -a /etc/hosts    # S3 keeps an account's settings at such a name
venv/bin/shellcheck -s bash -e SC2329 shell/*.sh
venv/bin/pytest -n 4 tests/cloud
node tests/first-check/linux.mjs                                    # the first check for Linux, in Docker, on Ubuntu and AlmaLinux
node tests/cloud.mjs --tested                                       # keeps the text that passed
```

The descriptions come from `https://SERVICE.googleapis.com/$discovery/rest?version=VERSION`. `FILES` in `gcp_sim.py` lists the ones it needs.
