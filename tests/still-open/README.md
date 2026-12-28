# The script that says what a name can still do

`run.py` takes the script out of `content/51-prove.md` and runs it with Microsoft's own command line. Only the network is simulated, by `az_sim.py`. GitHub's build doesn't have the Python packages for it, so run it by hand after a change:

```
python3 -m venv azv && azv/bin/pip install azure-cli
AZ_PYTHON=$PWD/azv/bin/python python3 tests/still-open/run.py && node tests/vault.mjs --tested-open
```

It needs `jq`. It takes about half a minute. Every tenant in it is made up. For each one it checks the verdict, that nothing unread is called closed, and that the script only reads.

What it can't show: that a real tenant answers the same, or what the Azure CLI may read there.
