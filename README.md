# n8n OpenAI Jan 6 / Jan 14 Model-Retirement Scanner

Free, read-only scanner from **Republic Ops** that finds OpenAI models in your n8n workflows that are scheduled to shut down.

## The problem

OpenAI is retiring several models that n8n workflows commonly call:

| Shutdown date | Models |
| --- | --- |
| **Jan 6, 2027** | `tts-1`, `tts-1-hd`, `gpt-4o-mini-tts` |
| **Jan 14, 2027** | `gpt-4o`, `gpt-4o-mini`, `gpt-4.1`, `gpt-4.1-mini` |
| Jan 20, 2027 and later | `gpt-4o-realtime` and other listed models |

A workflow that still points at one of these IDs can start failing without anyone touching it. This scanner lists every place those IDs appear, with the shutdown date and a suggested replacement.

Dates come from OpenAI's public deprecations page (checked 2026-12-27) and can change. Confirm with OpenAI before changing client workflows.

## Run it in one command (local, read-only)

Requires Node.js 18+. No `npm install`, no dependencies, no API keys. The CLI only reads workflow JSON files you exported; it makes no network requests and sends nothing anywhere.

```bash
git clone https://github.com/EnlightenedRepublic/n8n-openai-jan14-scanner.git
cd n8n-openai-jan14-scanner

# try it on the included samples
node fleet-scan-lite.mjs examples/sample-retiring-models.json
node fleet-scan-lite.mjs examples/sample-clean.json

# scan your own exports: in n8n open a workflow > menu > Download, put the files in exports/
node fleet-scan-lite.mjs exports/ --out retirement-report.md
```

Add `--json` for JSON output. Exit codes: 0 = scan finished, 1 = usage error, 2 = input problem.

## Scan a live n8n instance (optional)

Import `n8n-workflows/01-single-instance-openai-retirement-scanner.json` into n8n (**Workflows > Import from File**). It uses core nodes only and sends **GET requests only** to your own n8n public API. Put your n8n API key in the **Config (Edit Fields)** node, and clear it before you export or share the workflow. It never follows redirects and blocks metadata and link-local addresses. See [QUICKSTART.md](QUICKSTART.md).

## Trace which connected workflows an OpenAI shutdown could affect

Download [02-openai-migration-audit-dependency-tracing.json](n8n-workflows/02-openai-migration-audit-dependency-tracing.json) and import it into n8n (**Workflows > Import from File**). This additional workflow traces connections between AI and regular nodes and calls between workflows, then exports a prioritized CSV. It also flags suggested replacements that are retiring or require a different API, including the January 6 text-to-speech shutdown.

1. Click **Execute workflow** to run the built-in demo without credentials. Download the CSV from **Create Migration CSV**.
2. For live mode, create an **n8n API** credential using your instance URL followed by `/api/v1`, with permission to read workflows. Attach it to **Read Workflows from n8n**.
3. Set `mode` to `live` in **Config (Edit Fields)** and run again.
4. Optionally, activate the workflow after a successful live test to run daily at 9 AM. Successful scheduled live runs save history so later runs can show what changed. An incomplete scan stops without replacing saved history.

This workflow reads existing workflows without changing them and sends no messages. Live mode requires access to the n8n API on your plan. Tested on n8n 1.123.112; no community nodes or OpenAI API key are needed.
Dates and replacements for this additional workflow were checked on December 30, 2026 against [OpenAI's deprecations page](https://developers.openai.com/api/docs/deprecations).
A connection identifies a candidate for testing and does not prove that every downstream node will fail. Test replacements on a copy.

## What it checks

- Model IDs in model fields, including n8n resource-locator fields (`{ "__rl": true, "value": "gpt-4o" }`).
- Dated snapshots (`gpt-4o-2024-08-06`) and fine-tuned IDs (`ft:gpt-4o-mini:...`).
- Model IDs inside HTTP Request URLs, JSON bodies, and `{ name, value }` body/query parameters.
- Literal fallbacks inside expressions.
- Dynamic model expressions such as `={{ $json.model }}`, flagged **dynamic - needs review**.

It does not change, activate, or deactivate any workflow, and it does not check n8n version or node changes.

## Need us to migrate & harden your production workflows in 7 days?

If you run client workflows and want the migration done, tested, and handed back with a report, Republic Ops offers a **$1,500 7-Day Install Sprint**:
[https://www.enlightenedrepublic.tech/?utm_source=github&utm_medium=readme&utm_campaign=jan2027-scanners#install-sprint](https://www.enlightenedrepublic.tech/?utm_source=github&utm_medium=readme&utm_campaign=jan2027-scanners#install-sprint)

Want the same free scanner as a Whop download, or the paid multi-client kits (full n8n 2.x/3.x upgrade checks, dry-run model diffs, multi-client reports)?
Free kit on Whop: [https://whop.com/republic-ops/client-fleet-upgrade-kit-free/](https://whop.com/republic-ops/client-fleet-upgrade-kit-free/)

## License

See [LICENSE](LICENSE). This is the Republic Ops free-kit license that ships with the Whop download: free to use, run, and modify for your own work and client work; please don't resell it. n8n and OpenAI are trademarks of their respective owners; this project is not affiliated with or endorsed by them.
