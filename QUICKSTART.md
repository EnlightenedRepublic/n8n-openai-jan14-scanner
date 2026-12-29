# Quickstart - Single-Instance OpenAI Model-Retirement Scanner

## 30-second test (CLI)

Requires Node.js 18 or newer. No npm install.

    node fleet-scan-lite.mjs examples/sample-retiring-models.json

Expected: a Markdown table listing gpt-4o and gpt-4o-mini references with shutdown date 2027-01-14.

    node fleet-scan-lite.mjs examples/sample-clean.json
    node fleet-scan-lite.mjs examples/ --json

Exit codes: 0 = scan finished, 1 = usage error, 2 = input problem (missing file, malformed JSON, no workflow files).

## Scan your own exports (CLI)

1. In n8n, open a workflow, open the menu, and choose **Download** to export it as JSON.
2. Put the exports in one folder, for example exports/.
3. Run:

    node fleet-scan-lite.mjs exports/ --out retirement-report.md

## Scan a live instance (n8n workflow)

1. In n8n: **Workflows > Import from File**, choose n8n-workflows/01-single-instance-openai-retirement-scanner.json.
2. Open the **Config (Edit Fields)** node.
   - n8n_base_url: the instance URL. For the same instance, keep http://localhost:5678.
   - n8n_api_key: create a key under **Settings > n8n API** and paste it here. Clear it before you export or share the workflow.
   - execution_sample: set to 25 if you want recent executions checked for runtime model IDs.
3. Click **Execute workflow**.
4. Read the output: the first row is the summary, the next rows are findings.

The workflow is read-only. It only sends GET requests, never follows redirects, and blocks metadata and link-local addresses.

## If something fails

| Message | Fix |
| --- | --- |
| Paste a read-capable n8n API key | The key field still has the placeholder. |
| was refused (401) | Key is wrong, expired, or the public API is disabled on this instance. |
| Host ... is private | Set allow_private_hosts to true only for your own internal n8n. |
| returned a redirect | The URL points at a login page or proxy. Use the direct instance URL. |
