import { test } from "node:test";
import assert from "node:assert/strict";
import { Ledger } from "../js/ledger.js";

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";

const ADR_SHELL = "# 2. Implement as shell scripts\n\nDate: 2016-02-12\n\n## Status\n\nAccepted\n\n## Decision\n\nThe tool is implemented as shell scripts using grep, sed and awk.";
const ADR_OLD = "# 3. Store records in a database\n\n## Status\n\nSuperseded by 4\n\n## Decision\n\nStore decision records in a database.";

/** A fetch stand-in that answers from a map of URL to response, and counts calls. */
function fakeFetch(routes) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const route = routes[url] ?? Object.entries(routes).find(([key]) => key.endsWith("*") && url.startsWith(key.slice(0, -1)))?.[1];
    if (!route) return response(404, { message: "Not Found" });
    return typeof route === "function" ? route(url) : route;
  };
  fn.calls = calls;
  return fn;
}

function response(status, body, headers = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    json: async () => JSON.parse(text),
    text: async () => text,
  };
}

function repoRoutes(extra = {}) {
  return {
    [`${API}/repos/npryce/adr-tools`]: response(200, { full_name: "npryce/adr-tools", html_url: "https://github.com/npryce/adr-tools", default_branch: "master" }),
    [`${API}/repos/npryce/adr-tools/git/trees/master?recursive=1`]: response(200, {
      truncated: false,
      tree: [
        { type: "blob", path: "doc/adr/0002-implement-as-shell-scripts.md" },
        { type: "blob", path: "doc/adr/0003-store-records-in-a-database.md" },
        { type: "blob", path: "doc/adr/README.md" },
        { type: "blob", path: "src/adr-new" },
      ],
    }),
    [`${RAW}/npryce/adr-tools/master/doc/adr/0002-implement-as-shell-scripts.md`]: response(200, ADR_SHELL),
    [`${RAW}/npryce/adr-tools/master/doc/adr/0003-store-records-in-a-database.md`]: response(200, ADR_OLD),
    [`${API}/search/issues*`]: response(200, { total_count: 0, items: [] }),
    ...extra,
  };
}

test("listDecisions reads every record with status, link and whether it is current", async () => {
  const ledger = new Ledger({ fetch: fakeFetch(repoRoutes()) });
  const result = await ledger.listDecisions("npryce/adr-tools");
  assert.equal(result.ok, true);
  assert.equal(result.repo, "npryce/adr-tools");
  assert.equal(result.records.length, 2);
  assert.deepEqual(result.records[0], {
    title: "2. Implement as shell scripts",
    status: "Accepted",
    current: true,
    date: "2016-02-12",
    path: "doc/adr/0002-implement-as-shell-scripts.md",
    url: "https://github.com/npryce/adr-tools/blob/master/doc/adr/0002-implement-as-shell-scripts.md",
    decision: "The tool is implemented as shell scripts using grep, sed and awk.",
  });
  assert.equal(result.records[1].current, false);
});

test("listDecisions reads the repository only once in ten minutes", async () => {
  const fetch = fakeFetch(repoRoutes());
  const ledger = new Ledger({ fetch });
  await ledger.listDecisions("npryce/adr-tools");
  const first = fetch.calls.length;
  await ledger.listDecisions("https://github.com/npryce/adr-tools");
  assert.equal(fetch.calls.length, first);
});

test("checkProposal says already decided and quotes the current record", async () => {
  const ledger = new Ledger({ fetch: fakeFetch(repoRoutes()) });
  const result = await ledger.checkProposal("npryce/adr-tools", "Rewrite the shell scripts in Python");
  assert.equal(result.ok, true);
  assert.equal(result.verdict, "already_decided");
  assert.equal(result.records[0].title, "2. Implement as shell scripts");
  assert.deepEqual(result.records[0].sharedWords, ["shell", "script"]);
});

test("checkProposal reports a superseded record as related, not decided", async () => {
  const ledger = new Ledger({ fetch: fakeFetch(repoRoutes()) });
  const result = await ledger.checkProposal("npryce/adr-tools", "Keep the decision records in a database");
  assert.equal(result.verdict, "related");
  assert.equal(result.records[0].current, false);
});

test("checkProposal counts an issue closed as not planned", async () => {
  const issues = response(200, {
    total_count: 1,
    items: [{ number: 41, title: "Port adr-tools to Python", html_url: "https://github.com/npryce/adr-tools/issues/41", closed_at: "2019-03-01T10:00:00Z", body: "Python would be easier than shell" }],
  });
  const fetch = fakeFetch(repoRoutes({ [`${API}/search/issues*`]: issues }));
  const ledger = new Ledger({ fetch });
  const result = await ledger.checkProposal("npryce/adr-tools", "Port the tool to Python");
  assert.equal(result.verdict, "already_decided");
  assert.deepEqual(result.issues[0], {
    number: 41,
    title: "Port adr-tools to Python",
    url: "https://github.com/npryce/adr-tools/issues/41",
    closed: "2019-03-01",
    sharedWords: ["port", "python"],
  });
  const search = fetch.calls.find((url) => url.startsWith(`${API}/search/issues`));
  assert.match(decodeURIComponent(search), /repo:npryce\/adr-tools is:issue is:closed reason:"not planned"/);
});

test("checkProposal says no match honestly", async () => {
  const ledger = new Ledger({ fetch: fakeFetch(repoRoutes()) });
  const result = await ledger.checkProposal("npryce/adr-tools", "Add a dark mode to the website");
  assert.equal(result.verdict, "no_match");
  assert.match(result.note, /not proof/);
});

test("checkProposal refuses an empty proposal before any request", async () => {
  const fetch = fakeFetch(repoRoutes());
  const result = await new Ledger({ fetch }).checkProposal("npryce/adr-tools", "  ");
  assert.equal(result.ok, false);
  assert.equal(result.field, "proposal");
  assert.equal(fetch.calls.length, 0);
});

test("a missing or private repository is refused with a reason", async () => {
  const result = await new Ledger({ fetch: fakeFetch({}) }).listDecisions("nobody/nothing");
  assert.equal(result.ok, false);
  assert.match(result.reason, /not found or not public/);
});

test("GitHub's anonymous limit is refused with the time it resets", async () => {
  const limited = response(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1765400400" });
  const result = await new Ledger({ fetch: fakeFetch({ [`${API}/repos/npryce/adr-tools`]: limited }) }).listDecisions("npryce/adr-tools");
  assert.equal(result.ok, false);
  assert.match(result.reason, /limit/);
  assert.match(result.reason, /\d\d:\d\d UTC/);
});

test("a repository with no decision records says so", async () => {
  const fetch = fakeFetch({
    [`${API}/repos/a/b`]: response(200, { full_name: "a/b", html_url: "https://github.com/a/b", default_branch: "main" }),
    [`${API}/repos/a/b/git/trees/main?recursive=1`]: response(200, { truncated: false, tree: [{ type: "blob", path: "README.md" }] }),
  });
  const result = await new Ledger({ fetch }).listDecisions("a/b");
  assert.equal(result.ok, true);
  assert.equal(result.records.length, 0);
  assert.match(result.note, /no decision records/);
});

test("issues match on their title only, so long issue bodies add no noise", async () => {
  const issues = response(200, {
    total_count: 1,
    items: [{ number: 7, title: "Add a new spec type", html_url: "https://github.com/npryce/adr-tools/issues/7", closed_at: "2020-01-01T00:00:00Z", body: "Port this to Python please" }],
  });
  const ledger = new Ledger({ fetch: fakeFetch(repoRoutes({ [`${API}/search/issues*`]: issues })) });
  const result = await ledger.checkProposal("npryce/adr-tools", "Port the tool to Python");
  assert.deepEqual(result.issues, []);
});

test("a record that matches only in its body is related, not decided", async () => {
  const body = "# 9. Help comments\n\n## Status\n\nAccepted\n\n## Decision\n\nEvery shell script prints help.";
  const ledger = new Ledger({
    fetch: fakeFetch(repoRoutes({
      [`${API}/repos/npryce/adr-tools/git/trees/master?recursive=1`]: response(200, { tree: [{ type: "blob", path: "doc/adr/0009-help-comments.md" }] }),
      [`${RAW}/npryce/adr-tools/master/doc/adr/0009-help-comments.md`]: response(200, body),
    })),
  });
  const result = await ledger.checkProposal("npryce/adr-tools", "Rewrite every shell script in Go");
  assert.equal(result.verdict, "related");
});

test("weak matches are dropped when a much stronger record exists", async () => {
  const strong = "# 2. Implement as shell scripts\n\n## Status\n\nAccepted\n\n## Decision\n\nThe tool is shell scripts.";
  const weak = "# 5. Help comments\n\n## Status\n\nAccepted\n\n## Decision\n\nThe tool prints help from each script.";
  const ledger = new Ledger({
    fetch: fakeFetch(repoRoutes({
      [`${API}/repos/npryce/adr-tools/git/trees/master?recursive=1`]: response(200, { tree: [{ type: "blob", path: "doc/adr/0002-a.md" }, { type: "blob", path: "doc/adr/0005-b.md" }] }),
      [`${RAW}/npryce/adr-tools/master/doc/adr/0002-a.md`]: response(200, strong),
      [`${RAW}/npryce/adr-tools/master/doc/adr/0005-b.md`]: response(200, weak),
    })),
  });
  const result = await ledger.checkProposal("npryce/adr-tools", "Rewrite the tool's shell scripts in Python");
  assert.deepEqual(result.records.map((r) => r.title), ["2. Implement as shell scripts"]);
});
