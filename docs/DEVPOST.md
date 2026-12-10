# Devpost submission: Already Decided

Open Agentic Web Challenge, https://cognizant-agenticweb.devpost.com/
Deadline: 11 January 2027, 16:00 UTC.

Each block below is one field of the Devpost form, ready to paste. Every claim is backed by
code in this repository or by the live site; the file or behaviour is named where it helps a
judge check it.

---

## Project name

Already Decided

## Elevator pitch (tagline)

Before you open the issue, check the record. An open agentic website that tells contributors
and their agents, with links, whether a repo's maintainers already decided on an idea.

## Live site

https://muratbhh222-hub.github.io/already-decided/

## Source code

https://github.com/muratbhh222-hub/already-decided (MIT)

---

## Inspiration

Open-source maintainers write down why they chose things. Some keep architecture decision
records (ADRs): short Markdown files with a status, a date and the decision. All of them
close ideas they do not want as *not planned*. Contributors rarely find either before they
propose the same idea again, and AI coding agents find them even less: an agent drafting an
issue or a pull request has no habit of reading `docs/architecture-decisions/` first.

So the same proposals come back, and maintainers spend their time pointing at the record.
We wanted one question any person or agent can ask before they propose something: *was this
already decided here?*

## What it does

You give it a public GitHub repository and an idea in plain words. It answers with one of
three verdicts and the source each rests on:

- **Decided**: a current decision record whose title matches the idea, or an issue the
  maintainers closed as not planned whose title matches it. The record's decision text is
  quoted and linked.
- **Related**: only superseded, proposed or rejected records match, so the question may be
  open again.
- **No record**: nothing matched, and the site says plainly that this is not proof the idea
  was never discussed.

Examples that run on the live site:

| Repository | Idea | Verdict |
| --- | --- | --- |
| `backstage/backstage` | Switch our packages to default exports | Decided: *ADR003: Avoid Default Exports and Prefer Named Exports* |
| `home-assistant/architecture` | Add an integration that scrapes a website | Decided: *4. Webscraping* (Accepted) |
| `npryce/adr-tools` | Rewrite the tool in Python instead of shell scripts | Decided: *2. Implement as shell scripts* (Accepted) |
| `npryce/adr-tools` | Add a graphical user interface | No record |

The verdict is deterministic code, not model output (`js/decisions.js`, `js/ledger.js`).

The site has three ways in:

1. **The form** works without any key. Three example buttons fill it in.
2. **The assistant** ("Ask Already Decided") is a browser-run agent network. The visitor
   brings their own LLM key: *Connect with Otari* (the default router), *Connect with
   OpenRouter*, or a key pasted for another provider. The assistant calls the same reads as
   the form and is told to state only what a tool result shows (`already_decided.hocon`,
   `grounding_rules`).
3. **Other agentic websites** can call it. Its action bridge shares two read-only actions,
   `check_proposal(repo, proposal)` and `list_decisions(repo)`, with every origin, because
   both return only public GitHub data. A coding agent's site can ask "was this already
   decided?" before it drafts an issue or a pull request.

Everything runs in the visitor's browser. Nothing is stored on a server; there is no server.

## How we built it

- **Static site on GitHub Pages**: plain HTML, CSS and ES modules, no build step, no
  framework, no server code. A Content Security Policy in `index.html` allows scripts from
  the site's own origin only.
- **Open Agentic Web spec, Profile 0.3**: the site publishes
  - `already_decided.network.json`, the agent network, built from the HOCON source
    `already_decided.hocon` (one front agent, `already_decided_assistant`, model
    `alibaba/qwen3.8-flash` through Otari, at most 8 steps),
  - `agent-manifest.json`, which names the network, the BYOK router, the site actions and
    the bridge,
  - `.well-known/nsdeploy.json`, which exports the network under the alias
    `already_decided` for linking,
  - `runtime/`, the spec's patched copy of the nsdeploy browser runtime (Apache 2.0,
    unchanged here), which runs the network in the browser.
- **Site actions** (`site-actions.js`): `check_proposal`, `list_decisions` and
  `get_site_state` become the agent's `website_*` tools. All three only read, so none needs a
  confirmation dialog. The assistant and the form share one page object and one cache
  (`script.js`).
- **Action bridge** (`bridge/`): another site loads `bridge/action-bridge.html` in a hidden
  frame; `bridge/bridge-actions.js` registers the two public reads with
  `callerOrigins: ["*"]`. The page's own state (`get_site_state`) is not shared.
- **Reading GitHub without a login** (`js/ledger.js`): the repository and its file tree from
  `api.github.com`, records from `raw.githubusercontent.com`, issues closed as not planned
  through the search API. A repository is read once per ten minutes per page; at most 60
  records are read.
- **Reading ADRs** (`js/decisions.js`): any Markdown file in a folder named like `adr` or
  `decision`, or named like `adr003...`, minus templates and READMEs. It reads Nygard-style
  records, YAML front matter and inline `Status:` lines. The excerpt comes from the Decision
  section, else from a Proposal or Outcome section, never from metadata lines.
- **Matching**: keywords with stop words removed and plurals folded; a record must share two
  keywords with the idea (one if the idea has one). A word stem inside a title word counts as
  a title hit, so "scrapes" finds *Webscraping*. Matches scoring under 75% of the best one
  are dropped. Issues match on their titles only.
- **Safe rendering** (`js/render.js`): results are drawn with DOM methods only, never
  `innerHTML`, because titles and excerpts come from other people's repositories; links are
  shown only for `https://github.com/` addresses.
- **Tests**: `npm test` runs 36 Node tests: the matching rules, the GitHub client against
  stubbed responses (rate limit, missing repo, no records, superseded records), and runtime
  integration with a scripted model (the network is valid, the front agent checks a proposal
  and gets the record back, the bridge shares exactly the two public reads).

## Challenges we ran into

- **Not crying "Decided" too often.** Keyword matching finds a lot. A record now counts as
  the decision only when it is current *and* its title shares a word with the idea; a match
  in the body alone is only *Related*, and weak matches next to a strong one are dropped.
- **ADRs have no single format.** Some have a Decision section, some a Proposal section, some
  front matter, some a status line, some no status at all. Early excerpts showed lines like
  `Date: 2019-06-27` as the "decision"; the parser now skips metadata lines and reads list
  items as sentences.
- **GitHub's anonymous limits.** Without a login GitHub allows 60 core requests an hour per
  network and 10 searches a minute. The site reports a used-up limit with its reset time, and
  a failed issue search still returns the record matches with a note. GitHub's gateway errors
  (502/504) carry no CORS header, so the browser cannot read them; the site then says GitHub
  could not be reached.
- **Untrusted text in an agent's context.** Record titles and issue titles are written by
  strangers. The network's instructions tell the agent to treat tool results as data, and
  the page never renders them as HTML.
- **Static hosting only.** No server code is allowed, so there is no public MCP facade
  (`agent-mcp.json` says so) and the network file, including its instructions, is public.

## Accomplishments that we're proud of

- The verdict is honest by construction: *Decided* always comes with a link to the record or
  issue it rests on, and *No record* always says it is not proof.
- The form works for anyone without a key or an account; the assistant and partner sites use
  exactly the same reads.
- It is useful to other agents, not only to people: two public, read-only actions any
  agentic website can call.
- 36 tests, including runtime integration, and a live site that runs on free static hosting.

## What we learned

- Maintainers already record their decisions; the gap is that nobody, human or agent, looks
  before proposing. A small read-only tool at that moment is more useful than another
  chatbot.
- Determinism where it matters: the model explains, the code decides.
- Building for the agentic web means designing for callers you will never meet: clear input
  schemas, refusals with a reason and a field, and nothing that writes.

## What's next for Already Decided

- Read more places where decisions live: discussions, RFC folders, `CONTRIBUTING.md`, and
  pull requests closed without merging.
- Better matching for records that use other words for the same idea.
- An optional GitHub token for higher rate limits, kept in the visitor's browser.
- Listing on the spec's directory of agentic websites (pull request open:
  https://github.com/cognizant-ai-labs/agentic-web/pull/183) and linking it from coding-agent
  sites that draft issues.

## Built with

`javascript`, `html5`, `css3`, `github-pages`, `github-api`, `open-agentic-web`, `nsdeploy`,
`hocon`, `otari`, `openrouter`, `node.js` (tests)

---

## Testing instructions for judges

No account or key is needed for the check itself.

1. Open https://muratbhh222-hub.github.io/already-decided/
2. Under the form, click **backstage: default exports**. Expect a red **DECIDED** stamp and
   *ADR003: Avoid Default Exports and Prefer Named Exports* with its decision text and link.
3. Click **home-assistant: web scraping** (Decided, *4. Webscraping*) and **adr-tools:
   Python rewrite** (Decided, *2. Implement as shell scripts*).
4. Type `npryce/adr-tools` and `Add a graphical user interface`, then **Check the record**.
   Expect **NO RECORD** and the note that this is not proof it was never discussed.
5. Assistant: scroll to **Ask Already Decided**, open the AI model settings, choose
   *Connect with Otari* or *Connect with OpenRouter* (or paste a key for another provider),
   then ask "Was switching backstage/backstage to default exports already decided?". The
   assistant calls `website_check_proposal` and answers with the record and its link. Your
   messages and the GitHub data it reads go to the provider you chose.
6. For agents: the **For agents** section shows the network URL,
   `https://muratbhh222-hub.github.io/already-decided/already_decided`. Add it to another
   agentic site's `tools` and this origin to its `allowed_peers`; that site's visitor gets a
   consent card, then the two shared reads run through `bridge/action-bridge.html`.
7. Spec files: `already_decided.network.json`, `agent-manifest.json`,
   `.well-known/nsdeploy.json` and `runtime/index.js` are all served from the site root.
8. Code tests: `git clone https://github.com/muratbhh222-hub/already-decided && cd
   already-decided && npm test` (Node 22 or later, no dependencies to install).

Known limits a judge may hit:

- GitHub allows 60 unauthenticated core requests an hour per network and 10 searches a
  minute. Reading a new repository costs two core requests (cached for ten minutes per page),
  and each check costs one search. When the limit is used up, the site says so with the reset
  time; wait or switch networks.
- No record is not proof: matching is keyword-based, so a record that uses other words for
  the same idea is missed.
- Only Markdown files in folders named like `adr` or `decisions`, or named like `adr001`,
  count as records; at most 60 are read per repository.
- The assistant needs the visitor's own LLM key (BYOK); the form does not.

---

## How the project meets the judging criteria

**Stage One (conforming open agentic website).**

| Requirement | Where |
| --- | --- |
| Public conforming `.json` describing the agent network | `already_decided.network.json` (built from `already_decided.hocon`), named in `agent-manifest.json` |
| `runtime` that runs the network in the browser | `runtime/index.js`, booted by `site.js` |
| Interface for users or agents to interact with the network | "Ask Already Decided" chat; the action bridge for agents |
| Optional interface to configure LLMs and keys | AI model settings: Connect with Otari, Connect with OpenRouter, or a pasted key |
| Network interacts with the website and can be called by other agentic websites | `site-actions.js` (3 page tools); `bridge/bridge-actions.js` (2 shared reads, every origin); `.well-known/nsdeploy.json` export |

**Technological Implementation.** Uses the spec's moving parts end to end: HOCON network,
manifest, site actions as `website_*` tools, the action bridge with an explicit caller list,
linking export, BYOK router. One rule engine (`js/decisions.js`, `js/ledger.js`) serves the
form, the assistant and partner sites, with a shared cache. 36 tests including runtime
integration. Strict CSP, DOM-only rendering of untrusted text, refusals with a reason and a
field instead of thrown errors.

**Design.** A complete product, not a demo: one question, one form, three verdict stamps
(Decided, Related, No record) with the record, its status, date, path, quoted decision and
the words it matched on. Example buttons for a first visit, a "For agents" section that shows
the site's own network URL, an assistant that works on the same data, and a page that keeps
working when the assistant cannot load.

**Potential Impact.** The audience is specific: open-source contributors and the coding
agents that draft issues and pull requests for them, and the maintainers who answer the same
proposals again. It works on any public GitHub repository today, with no setup by the
maintainers: it reads what they already wrote. The two shared reads are a tool other
agentic websites can call, and the code is MIT-licensed.

**Quality of the Idea.** Not a chatbot over docs: a pre-flight check at the moment before a
proposal is made, for people and agents alike. It treats maintainers' records as the source
of truth, keeps the verdict out of the model's hands, and is honest about absence: no record
is not proof.

---

## Mozilla Otari (fill in before submitting)

The site uses Otari as its default LLM router (`agent-manifest.json`, `llm_router`), and the
assistant offers *Connect with Otari*.

- Otari account email: **[Murat fills this in]**
- A problem we faced with Otari and how it could improve: **[Murat writes one or two
  sentences from his own experience]**

## Video (to do)

- Under two minutes, showing the site running in a browser.
- Murat explains it in his own voice (not AI-generated).
- Uploaded to YouTube as public; link goes in the Devpost form.
- No third-party music or logos without permission.

## Screenshots

Taken from the live site at 1920x1080, kept locally in `docs/screenshots/` (not in the
repository):

1. `01-hero.png`: the hero and the empty form
2. `02-decided-backstage.png`: DECIDED for backstage/backstage, default exports
3. `03-no-record-adr-tools.png`: NO RECORD for npryce/adr-tools, graphical user interface
4. `04-for-agents.png`: the "For agents" section with the network URL
5. `05-assistant-byok.png`: the assistant asking for the visitor's key (Otari or OpenRouter)
6. `06-network-json.png`: the public agent network file
