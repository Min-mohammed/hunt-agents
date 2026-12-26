# Tests for the hunts

Each JSON file here is one case: made-up log rows with an attack planted among normal activity, the name of one query in `data/queries*.txt`, and what has to come back. `run.py` runs the query on Microsoft's own Kusto engine, which Microsoft publishes as a container, the Kusto emulator. Nothing leaves the computer.

```bash
docker run -d --name kusto -e ACCEPT_EULA=Y -m 4G -p 127.0.0.1:8080:8080 mcr.microsoft.com/azuredataexplorer/kustainer-linux:latest
python3 tests/hunts/run.py                                              # every case
python3 tests/hunts/run.py tests/hunts/after-cut.vault-and-graph.json   # one case, and the rows that came back
```

`ACCEPT_EULA=Y` says that you accept Microsoft's licence terms for the emulator, so read them first.

The tables get Microsoft's column lists, which are in `schemas.json`. They come from Microsoft's reference pages for the tables and from the [Azure-Sentinel](https://github.com/Azure/Azure-Sentinel) repository (MIT License). A case that needs a column the reference doesn't have names it under `extra_columns`. The top of `run.py` describes what a case can hold.

What a passing case shows: on Microsoft's engine, the query finds the planted rows and leaves the others out.

What it can't show: that your tables hold such rows, that a real log looks like the made-up one, or that a threshold fits your tenant. Sentinel and Defender XDR don't support every part of the language that this engine does, so a query that runs here can still be refused there. Not every query has a case.

`npm test` doesn't run these cases, because they need Docker.
