# Already Decided

**Before you open the issue, check the record.**

Open-source maintainers write down why they chose things: in decision records (ADRs), and by
closing ideas as *not planned*. Contributors, and more and more their AI agents, rarely find
those before they propose the same idea again. Already Decided reads both for any public
GitHub repository and says, with links, whether an idea was already settled.

It is an **open agentic website** built to the
[Open Agentic Web MVP spec (Profile 0.3)](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md):
a static site with a browser-run agent network, BYOK inference, and two public reads that any
other agent site may call.

## What it does

| You ask | It answers |
| --- | --- |
| "Switch backstage/backstage to default exports" | **Decided**: ADR003 *Avoid Default Exports and Prefer Named Exports*, with its decision text and link |
| "Add an integration that scrapes a website" in home-assistant/architecture | **Decided**: ADR 4 *Webscraping*, Accepted |
| "Rewrite adr-tools in Python" | **Decided**: ADR 2 *Implement as shell scripts*, Accepted |
| An idea with no record | **No record**, and that this is not proof it was never discussed |

Verdicts are deterministic code, not model output:

- **Decided** needs a current record whose title matches the idea, or an issue closed as not
  planned whose title matches it.
- **Related** means only superseded, proposed or rejected records match: the question may be
  open again.
- **No record** says so honestly.

The page's form works without any key. The assistant (bring your own key, Otari by default)
explains the result in plain words and is grounded on the same tool results.

## For other agent sites

Network URL: `<this site's folder>/already_decided`. Its bridge shares two reads with every
origin (`callerOrigins: ["*"]`), because both return only public GitHub data:

- `check_proposal(repo, proposal)`: verdict, matching records and issues, note
- `list_decisions(repo)`: every decision record with status, date, decision text and link

A coding agent's site can call it before drafting an issue or pull request. Check it with
the spec's tool: `node check_partner.mjs <site>/already_decided`.

## Linked site

The assistant can ask one partner site,
[LicenseLedger](https://kevin9327.github.io/license-ledger/), network URL
`https://kevin9327.github.io/license-ledger/license_ledger`. It does so only when the visitor
asks about the licenses or known vulnerabilities (CVEs) of a repository's dependencies, such
as before proposing a new dependency. Decisions stay this site's job.

- **The consent card** names LicenseLedger and its host, `kevin9327.github.io`, and shows the
  first 140 characters of the request before anything is fetched from that site. **Always
  allow** skips the card for that host until the page is reloaded. Declining contacts
  nothing.
- **The request** is one line, such as "Audit licenses and CVEs of owner/name for an MIT
  project." The assistant is told never to put names, emails, phone numbers or codes in it.
  The runtime does not filter it, so the visitor checks it on the card.
- **What runs.** LicenseLedger's network runs in this browser on the visitor's key, with only
  the reads its bridge shares with every site (`inspect_github_repo`,
  `scan_osv_vulnerabilities`, `get_spdx_matrix_rules`). It reads public manifests and OSV.dev.
  A call costs more than the card's token estimate. LicenseLedger may in turn ask its own
  partners (Shutdown Clerk, Agent Customs), each after its own card.
- Its origin is the only entry in `allowed_peers`; `peer_policy` stays closed. Check it with
  `node check_partner.mjs https://kevin9327.github.io/license-ledger/license_ledger --origin https://muratbhh222-hub.github.io`.

## Run it

```shell
npm test                                     # 38 tests: matching rules, GitHub client, runtime integration
node tools/serve_site.mjs . --port 8090      # then open http://localhost:8090
```

## How it reads GitHub

All reads run in the visitor's browser with no login: the repository and its file tree from
`api.github.com`, records from `raw.githubusercontent.com`, issues through the search API.
Both hosts allow browser requests (CORS `*`). A repository is read once per ten minutes per
page. Nothing is stored or sent anywhere else, except what the visitor chooses to send to
their LLM provider through the assistant, and a request they allow on a card to LicenseLedger.

## Limits

- GitHub allows 60 reads an hour per network without a login, and 10 issue searches a minute.
  When the limit is used up, the site says so with the reset time. A failed issue search
  still returns the record matches, with a note.
- Matching is keyword-based (shared words, folded plurals, word stems in titles). It finds
  records that use the visitor's words; a record that uses other words for the same idea is
  missed.
- Only Markdown files in folders named like `adr` or `decisions` (or named `adr001...`) count
  as records; at most 60 are read.
- Static hosting only, with the spec's patched copy of the nsdeploy runtime in `runtime/`.
- The LLM provider must allow CORS. The network file, including instructions, is public.

## Files

| Path | Purpose |
| --- | --- |
| `js/decisions.js` | Pure rules: repo names, ADR discovery and parsing, keyword matching, status |
| `js/ledger.js` | GitHub reads, cache, verdict, refusals |
| `js/render.js` | Draws a result with DOM methods only (no `innerHTML`) |
| `js/action-schemas.js` | The two shared reads, described once for the page and the bridge |
| `script.js` | The page object the form and the assistant share |
| `site-actions.js`, `bridge/bridge-actions.js` | The agent tools on this page and for other sites |
| `already_decided.hocon` | The agent network (built into `already_decided.network.json`) |

## License

MIT. The `runtime/` folder keeps its own license (`runtime/LICENSE.txt`).
