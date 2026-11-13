# Samples

A small neutral project to try the AppHost on (`../DevHub.AppHost/README.md`).

- `manifest.json`: a catalog API, an orders API that calls it (switchable local or "dev"), a Node web app, a Redis container and one external node.
- `other/manifest.json`: a second project with different names on disjoint ports; the AppHost's code is the same.
- `values.example/values.local.json.example`: the shape of the values file. Copy it to `values.local.json` in a folder outside every repo (git ignores `values.*.json`) and point `DEVHUB_VALUES_DIR` at it.

```powershell
$env:DEVHUB_MANIFEST   = "<repo>/DevSecrets/samples/manifest.json"
$env:DEVHUB_VALUES_DIR = "<folder with values.local.json>"
aspire start --apphost DevSecrets/DevHub.AppHost --non-interactive --nologo
```
