import { test } from "node:test";
import assert from "node:assert/strict";
import { Render } from "../js/render.js";

const base = { ok: true, repo: "npryce/adr-tools", url: "https://github.com/npryce/adr-tools", note: "A current record covers this.", records: [], issues: [] };

test("the screen-reader summary names the verdict, the repository and what was found", () => {
  const result = { ...base, verdict: "already_decided", records: [{}, {}], issues: [{}] };
  assert.equal(Render.summary(result), "Decided: npryce/adr-tools. A current record covers this. 2 decision records and 1 issue closed as not planned.");
});

test("the screen-reader summary says when nothing was found", () => {
  assert.equal(Render.summary({ ...base, verdict: "no_match", note: "Nothing found." }), "No record: npryce/adr-tools. Nothing found. 0 decision records and 0 issues closed as not planned.");
});

test("the screen-reader summary of a refusal is its reason", () => {
  assert.equal(Render.summary({ ok: false, reason: "Give a repository as owner/name." }), "Give a repository as owner/name.");
});
