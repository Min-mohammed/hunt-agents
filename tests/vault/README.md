# The scripts for a key vault that was read

`run.py` takes the scripts out of `content/30d-vault.md` and runs them with Microsoft's own command line. Only the network is simulated, by `az_sim.py`. GitHub's build doesn't have the Python packages for it, so run it by hand after a change:

```
python3 -m venv azv && azv/bin/pip install azure-cli
AZ_PYTHON=$PWD/azv/bin/python python3 tests/vault/run.py && node tests/vault.mjs --tested
```

It needs `jq`. It takes about half a minute. The secrets in it are made up, and it checks that none of them is ever printed.

What it can't show: that a real vault answers the same, how long a change takes, and what your own rights allow.
