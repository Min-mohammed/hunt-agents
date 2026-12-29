# The scripts for a data factory

`run.py` takes the scripts out of `content/27a-s22.md` and runs them with Microsoft's own command line. Only the network is simulated, by `az_sim.py`. GitHub's build doesn't have the Python packages for it, so run it by hand after a change:

```
python3 -m venv azv && azv/bin/pip install azure-cli
AZ_PYTHON=$PWD/azv/bin/python python3 tests/factory/run.py && node tests/vault.mjs --tested-factory
```

It needs `jq`. It takes under a minute. The factory in it is made up, and follows Microsoft's published description of the interface (Microsoft.DataFactory 2018-06-01).

What it can't show: that a real factory answers the same, how long a cancelled run takes to end, or whether a new key disconnects a server that has already joined.
