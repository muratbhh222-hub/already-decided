// Reads a public GitHub repository's decisions: its decision records (ADRs) and the
// issues its maintainers closed as not planned. GitHub allows these reads from any
// browser page without a key, so the page, the site actions and the bridge share them.
import { Decisions } from "./decisions.js";

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
const CACHE_MS = 10 * 60 * 1000;
const MAX_RECORDS = 60;
const MAX_MATCHES = 5;
const MAX_SEARCH_WORDS = 6;
const ISSUES_PER_SEARCH = 30;
const MAX_PROPOSAL = 500;
// A match scoring below this share of the best match is noise next to it.
const RELATIVE_CUTOFF = 0.75;

/**
 * A refusal that changes nothing, in the shape the runtime expects.
 *
 * :param reason: What the visitor should know.
 * :param field: The input it is about.
 * :return: {ok: false, reason, field}.
 */
function refuse(reason, field = "repo") {
  return { ok: false, reason, field };
}

/**
 * An answer from GitHub that is not a success, carrying a readable reason.
 */
class GitHubRefusal extends Error {}

/**
 * Checks proposals against one repository's recorded decisions.
 */
export class Ledger {
  /**
   * :param options: {fetch, now}; both default to the browser's own.
   */
  constructor({ fetch = (...args) => globalThis.fetch(...args), now = () => Date.now() } = {}) {
    this.fetch = fetch;
    this.now = now;
    this.cache = new Map();
  }

  /**
   * List every decision record in a repository.
   *
   * :param repoInput: "owner/name" or a github.com address.
   * :return: {ok, repo, url, records, note} or a refusal.
   */
  async listDecisions(repoInput) {
    const repo = Decisions.parseRepo(repoInput);
    if (!repo.ok) return repo;
    const loaded = await this.load(repo);
    if (!loaded.ok) return loaded;
    return {
      ok: true,
      repo: loaded.repo,
      url: loaded.url,
      records: loaded.records.map(Ledger.publicRecord),
      note: loaded.note,
    };
  }

  /**
   * Check whether a proposal was already decided in a repository.
   *
   * :param repoInput: "owner/name" or a github.com address.
   * :param proposal: The idea, in plain words.
   * :return: {ok, repo, proposal, verdict, records, issues, note} or a refusal.
   */
  async checkProposal(repoInput, proposal) {
    const text = typeof proposal === "string" ? proposal.trim() : "";
    if (!text) return refuse("Say what you want to propose, such as \"switch to default exports\".", "proposal");
    if (text.length > MAX_PROPOSAL) return refuse(`Keep the proposal under ${MAX_PROPOSAL} characters.`, "proposal");
    if (Decisions.keywords(text).length === 0) return refuse("The proposal needs at least one specific word, such as a tool or feature name.", "proposal");
    const repo = Decisions.parseRepo(repoInput);
    if (!repo.ok) return repo;
    const loaded = await this.load(repo);
    if (!loaded.ok) return loaded;

    const matches = Ledger.strongest(Decisions.rank(loaded.records, text)).slice(0, MAX_MATCHES);
    const search = await this.notPlannedIssues(loaded, text);
    const verdict = Ledger.verdict(matches, search.issues);
    const records = matches.map((record) => ({ ...Ledger.publicRecord(record), sharedWords: record.sharedWords }));
    return {
      ok: true,
      repo: loaded.repo,
      url: loaded.url,
      proposal: text,
      verdict,
      records,
      issues: search.issues,
      note: [Ledger.verdictNote(verdict), loaded.note, search.note].filter(Boolean).join(" "),
    };
  }

  /**
   * Keep the matches that are close to the best one.
   *
   * :param ranked: Matches from Decisions.rank, best first.
   * :return: The matches scoring at least RELATIVE_CUTOFF of the best.
   */
  static strongest(ranked) {
    const best = ranked[0]?.score ?? 0;
    return ranked.filter((record) => record.score >= best * RELATIVE_CUTOFF);
  }

  /**
   * Decide the verdict from the matches. A record counts as the decision only when it is
   * current and its title shares a word with the proposal; a match in the body alone is
   * related.
   *
   * :param records: Matching decision records, with titleHits.
   * :param issues: Matching issues closed as not planned.
   * :return: "already_decided", "related" or "no_match".
   */
  static verdict(records, issues) {
    const decided = records.some((record) => record.current && record.titleHits > 0);
    if (issues.length > 0 || decided) return "already_decided";
    return records.length > 0 ? "related" : "no_match";
  }

  /**
   * One sentence that says what the verdict means.
   *
   * :param verdict: The verdict.
   * :return: The sentence.
   */
  static verdictNote(verdict) {
    if (verdict === "already_decided") return "The maintainers already decided on this: read the linked record or issue before proposing it again.";
    if (verdict === "related") return "Only records that are superseded, proposed or rejected match: the question may be open again.";
    return "No decision record and no issue closed as not planned matched. That is not proof it was never discussed.";
  }

  /**
   * The fields of a record that callers see.
   *
   * :param record: A loaded record.
   * :return: A copy without the ranking text.
   */
  static publicRecord({ title, status, current, date, path, url, decision }) {
    return { title, status, current, date, path, url, decision };
  }

  /**
   * Load a repository's records, from the cache when it is fresh.
   *
   * :param repo: {owner, name}.
   * :return: {ok, repo, url, branch, records, note} or a refusal.
   */
  async load({ owner, name }) {
    const key = `${owner}/${name}`.toLowerCase();
    const cached = this.cache.get(key);
    if (cached && this.now() - cached.at < CACHE_MS) return cached.value;
    let value;
    try {
      value = await this.readRepo(owner, name);
    } catch (error) {
      if (!(error instanceof GitHubRefusal)) throw error;
      return refuse(error.message);
    }
    this.cache.set(key, { at: this.now(), value });
    return value;
  }

  /**
   * Read the repository, its file list and its decision records from GitHub.
   *
   * :param owner: The owner.
   * :param name: The repository name.
   * :return: The loaded repository.
   * :raises GitHubRefusal: When GitHub refuses or cannot be reached.
   */
  async readRepo(owner, name) {
    const meta = await this.getJson(`${API}/repos/${owner}/${name}`, `${owner}/${name}`);
    const branch = meta.default_branch;
    const repo = meta.full_name || `${owner}/${name}`;
    const tree = await this.getJson(`${API}/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, repo);
    const paths = (tree.tree || [])
      .filter((entry) => entry.type === "blob" && Decisions.isDecisionPath(entry.path))
      .map((entry) => entry.path)
      .sort();
    const kept = paths.slice(0, MAX_RECORDS);
    const records = await Promise.all(kept.map((path) => this.readRecord(repo, branch, path)));
    const notes = [];
    if (paths.length === 0) notes.push("This repository has no decision records (ADRs) that could be found.");
    if (paths.length > MAX_RECORDS) notes.push(`Only the first ${MAX_RECORDS} of ${paths.length} records were read.`);
    if (tree.truncated) notes.push("The repository is too large for GitHub to list every file, so some records may be missing.");
    return { ok: true, repo, url: meta.html_url || `https://github.com/${repo}`, branch, records, note: notes.join(" ") };
  }

  /**
   * Read and parse one decision record.
   *
   * :param repo: "owner/name".
   * :param branch: The default branch.
   * :param path: The record's path.
   * :return: The parsed record with its link and whether it is current.
   */
  async readRecord(repo, branch, path) {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const response = await this.request(`${RAW}/${repo}/${encodeURIComponent(branch)}/${encodedPath}`);
    const markdown = response.ok ? await response.text() : "";
    const record = Decisions.parseAdr(markdown, path);
    return {
      ...record,
      current: Decisions.isCurrent(record.status),
      path,
      url: `https://github.com/${repo}/blob/${encodeURIComponent(branch)}/${encodedPath}`,
    };
  }

  /**
   * Search the issues closed as not planned that share words with the proposal.
   *
   * :param loaded: The loaded repository.
   * :param proposal: The proposal text.
   * :return: {issues, note}; a failed search gives no issues and a note, not a refusal.
   */
  async notPlannedIssues(loaded, proposal) {
    const words = Decisions.keywords(proposal).slice(0, MAX_SEARCH_WORDS);
    const query = `repo:${loaded.repo} is:issue is:closed reason:"not planned" ${words.join(" OR ")}`;
    let found;
    try {
      found = await this.getJson(`${API}/search/issues?q=${encodeURIComponent(query)}&per_page=${ISSUES_PER_SEARCH}`, loaded.repo);
    } catch (error) {
      if (!(error instanceof GitHubRefusal)) throw error;
      return { issues: [], note: `Issues were not searched: ${error.message}` };
    }
    const candidates = (found.items || []).map((item) => ({
      number: item.number,
      title: item.title,
      url: item.html_url,
      closed: String(item.closed_at || "").slice(0, 10),
      // Titles only: long issue bodies share common words with almost anything.
      text: "",
    }));
    const issues = Decisions.rank(candidates, proposal)
      .slice(0, MAX_MATCHES)
      .map(({ number, title, url, closed, sharedWords }) => ({ number, title, url, closed, sharedWords }));
    return { issues, note: "" };
  }

  /**
   * GET a GitHub API address and return its JSON, or throw a readable refusal.
   *
   * :param url: The address.
   * :param repo: The repository, for messages.
   * :return: The parsed JSON.
   * :raises GitHubRefusal: For a missing repository, a used-up limit or any other failure.
   */
  async getJson(url, repo) {
    const response = await this.request(url);
    if (response.ok) return response.json();
    if (Ledger.isRateLimited(response)) throw new GitHubRefusal(Ledger.rateLimitReason(response));
    if (response.status === 404) throw new GitHubRefusal(`GitHub repository ${repo} was not found or not public.`);
    if (response.status === 409) throw new GitHubRefusal(`GitHub repository ${repo} is empty.`);
    throw new GitHubRefusal(`GitHub answered ${response.status} for ${repo}. Try again in a minute.`);
  }

  /**
   * Send a request, turning a network failure into a refusal.
   *
   * :param url: The address.
   * :return: The response.
   * :raises GitHubRefusal: When GitHub cannot be reached.
   */
  async request(url) {
    try {
      return await this.fetch(url, { headers: { Accept: "application/vnd.github+json" } });
    } catch (error) {
      throw new GitHubRefusal(`GitHub could not be reached (${error instanceof Error ? error.message : "network error"}).`);
    }
  }

  /**
   * Say whether GitHub refused because the anonymous limit is used up.
   *
   * :param response: The response.
   * :return: True for a 403 or 429 with no requests left.
   */
  static isRateLimited(response) {
    return (response.status === 403 || response.status === 429) && response.headers.get("x-ratelimit-remaining") === "0";
  }

  /**
   * Explain the limit and when it resets.
   *
   * :param response: The limited response.
   * :return: The reason.
   */
  static rateLimitReason(response) {
    const reset = Number(response.headers.get("x-ratelimit-reset"));
    const at = Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000).toISOString().slice(11, 16) : "";
    return `GitHub's limit for reads without a login is used up for this network (60 an hour, 10 searches a minute).${at ? ` It resets at ${at} UTC.` : " Try again later."}`;
  }
}
