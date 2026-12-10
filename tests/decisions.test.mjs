import { test } from "node:test";
import assert from "node:assert/strict";
import { Decisions } from "../js/decisions.js";

test("parseRepo accepts owner/name and GitHub URLs", () => {
  assert.deepEqual(Decisions.parseRepo("npryce/adr-tools"), { ok: true, owner: "npryce", name: "adr-tools" });
  assert.deepEqual(Decisions.parseRepo(" https://github.com/backstage/backstage/tree/master/docs "), { ok: true, owner: "backstage", name: "backstage" });
  assert.deepEqual(Decisions.parseRepo("github.com/home-assistant/architecture.git"), { ok: true, owner: "home-assistant", name: "architecture" });
});

test("parseRepo refuses anything that is not a public repo name", () => {
  assert.equal(Decisions.parseRepo("").ok, false);
  assert.equal(Decisions.parseRepo("just-a-word").ok, false);
  assert.equal(Decisions.parseRepo("https://gitlab.com/a/b").ok, false);
  assert.equal(Decisions.parseRepo("a/b c").ok, false);
});

test("isDecisionPath finds ADR folders and skips templates and readmes", () => {
  assert.equal(Decisions.isDecisionPath("doc/adr/0002-implement-as-shell-scripts.md"), true);
  assert.equal(Decisions.isDecisionPath("docs/architecture-decisions/adr003-avoid-default-exports.md"), true);
  assert.equal(Decisions.isDecisionPath("docs/architecture/decisions/0002-hosting-platforms.md"), true);
  assert.equal(Decisions.isDecisionPath("docs/architecture-decisions/adr000-template.md"), false);
  assert.equal(Decisions.isDecisionPath("EMPTY-ADR.md"), false);
  assert.equal(Decisions.isDecisionPath("doc/adr/README.md"), false);
  assert.equal(Decisions.isDecisionPath("src/adr/thing.ts"), false);
  assert.equal(Decisions.isDecisionPath("docs/guide.md"), false);
});

const NYGARD = `# 2. Implement as shell scripts

Date: 2016-02-12

## Status

Accepted

## Context

ADRs are plain text files.

## Decision

The tool is implemented as shell scripts that use standard Unix
tools -- grep, sed, awk, etc.

## Consequences

Fine.`;

const FRONT_MATTER = `---
id: adrs-adr003
title: 'ADR003: Avoid Default Exports and Prefer Named Exports'
description: log
---

## Context

ESModules have default exports.

## Decision

We will avoid default exports in all packages.`;

test("parseAdr reads a Nygard-style record", () => {
  const adr = Decisions.parseAdr(NYGARD, "doc/adr/0002-implement-as-shell-scripts.md");
  assert.equal(adr.title, "2. Implement as shell scripts");
  assert.equal(adr.status, "Accepted");
  assert.equal(adr.date, "2016-02-12");
  assert.match(adr.decision, /^The tool is implemented as shell scripts/);
  assert.doesNotMatch(adr.decision, /Consequences/);
});

test("parseAdr reads a title from front matter and falls back to the file name", () => {
  const adr = Decisions.parseAdr(FRONT_MATTER, "docs/architecture-decisions/adr003-avoid-default-exports.md");
  assert.equal(adr.title, "ADR003: Avoid Default Exports and Prefer Named Exports");
  assert.equal(adr.status, "");
  assert.match(adr.decision, /avoid default exports/);
  const bare = Decisions.parseAdr("Just text.", "adr/0007-use-redis-cache.md");
  assert.equal(bare.title, "0007 use redis cache");
});

test("parseAdr reads an inline status line", () => {
  const adr = Decisions.parseAdr("# Use Kafka\n\nStatus: Superseded by ADR-9\n\n## Decision Outcome\n\nChosen option: Kafka.", "adr/1.md");
  assert.equal(adr.status, "Superseded by ADR-9");
  assert.match(adr.decision, /Chosen option: Kafka/);
});

test("keywords drops stop words and folds plurals", () => {
  assert.deepEqual(Decisions.keywords("Should we switch to default exports?"), ["switch", "default", "export"]);
});

test("rank keeps records sharing two keywords, best first", () => {
  const records = [
    { title: "Avoid default exports and prefer named exports", text: "We will avoid default exports." },
    { title: "Hosting platforms", text: "We host on AWS." },
    { title: "Module export structure", text: "Packages use named exports in index files." },
  ];
  const ranked = Decisions.rank(records, "Switch the packages to default exports");
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].title, "Avoid default exports and prefer named exports");
  assert.deepEqual(ranked[0].sharedWords, ["default", "export"]);
});

test("rank with a one-word topic needs only that word", () => {
  const ranked = Decisions.rank([{ title: "Webscraping", text: "We do not accept webscraping integrations." }], "webscraping");
  assert.equal(ranked.length, 1);
});

test("isSettled treats superseded, rejected and deprecated records as not current", () => {
  assert.equal(Decisions.isCurrent("Accepted"), true);
  assert.equal(Decisions.isCurrent(""), true);
  assert.equal(Decisions.isCurrent("Superseded by ADR-9"), false);
  assert.equal(Decisions.isCurrent("Rejected"), false);
  assert.equal(Decisions.isCurrent("Deprecated"), false);
  assert.equal(Decisions.isCurrent("Proposed"), false);
});

test("decision text drops code blocks and link syntax and stays short", () => {
  const md = "# X\n\n## Decision\n\nWe will stop using `default` exports, see [React.lazy](https://react.dev/lazy). Use named ones.\n\n```ts\nconst a = 1;\n```\n\nMore text that goes on.";
  const adr = Decisions.parseAdr(md, "adr/1.md");
  assert.equal(adr.decision, "We will stop using default exports, see React.lazy. Use named ones. More text that goes on.");
});

test("a title counts as matched when a word stem sits inside a title word", () => {
  const ranked = Decisions.rank([{ title: "4. Webscraping", text: "We do not accept integrations that scrape a website." }], "Add an integration that scrapes a website");
  assert.equal(ranked[0].titleHits, 1);
});

test("without a Decision section the excerpt comes from Proposal, never from metadata lines", () => {
  const md = "# 4. Webscraping\n\nDate: 2019-06-27\n\nArchitecture issue: [#252](https://x)\n\n## Status\n\nAccepted\n\n## Context\n\nScraping is fragile.\n\n## Proposal\n\nNo new integrations that scrape websites.";
  assert.equal(Decisions.parseAdr(md, "adr/0004.md").decision, "No new integrations that scrape websites.");
  const bare = "# Title\n\nDate: 2020-01-01\n\nStatus: Accepted\n\nWe chose Postgres.";
  assert.equal(Decisions.parseAdr(bare, "adr/1.md").decision, "We chose Postgres.");
});

test("list items in a decision end as sentences", () => {
  const md = "# X\n\n## Decision\n\n- We no longer accept scrapers\n- We remove old ones;\n- Custom code is fine.";
  assert.equal(Decisions.parseAdr(md, "adr/1.md").decision, "We no longer accept scrapers. We remove old ones; Custom code is fine.");
});
