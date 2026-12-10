// Pure rules for reading decision records and matching them to a proposal.
// No network and no page: the page, the site actions and the bridge all use these.

const STOP_WORDS = new Set([
  "a", "about", "add", "again", "all", "already", "also", "an", "and", "any", "are", "as", "at",
  "be", "been", "but", "by", "can", "could", "decide", "decided", "decision", "did", "do", "does",
  "for", "from", "get", "had", "has", "have", "how", "i", "if", "in", "instead", "into", "is", "it",
  "its", "let", "lets", "make", "maybe", "me", "more", "my", "no", "not", "now", "of", "on", "or",
  "our", "out", "please", "project", "repo", "repository", "should", "so", "than", "that", "the",
  "their", "them", "then", "there", "these", "they", "this", "to", "us", "use", "using", "was",
  "we", "were", "what", "when", "which", "who", "why", "will", "with", "would", "you", "your",
]);

const MIN_WORD_LENGTH = 3;
const MIN_STEM = 4;
const MAX_EXCERPT = 600;
// Lines like "Date: 2019-06-27" or "Architecture issue: #252" describe a record, they are not its decision.
const METADATA_LINE = /^[*_]*[A-Za-z][\w -]{0,30}[*_]*:\s*\S/;
const MAX_RANK_TEXT = 2000;
const TITLE_WEIGHT = 1;
const REQUIRED_SHARED = 2;

const DECISION_DIR = /(^|\/)[^/]*(adr|decision)[^/]*\//i;
const ADR_FILE = /(^|\/)adr[-_ ]?\d+[^/]*\.mdx?$/i;
const MARKDOWN = /\.mdx?$/i;
const SKIPPED_FILE = /(^|\/)(readme|index|template|toc)[^/]*\.mdx?$|template|empty-adr/i;
const CURRENT_STATUS = /accepted|approved|adopted|agreed|decided|implemented|done/i;
const NOT_CURRENT_STATUS = /supersed|reject|deprecat|propos|draft|withdrawn|replaced|obsolete/i;

/**
 * Reads decision records and matches them against a proposal.
 */
export class Decisions {
  /**
   * Read a public GitHub repository name from "owner/name" or a github.com address.
   *
   * :param input: What the visitor typed.
   * :return: {ok: true, owner, name} or {ok: false, reason, field}.
   */
  static parseRepo(input) {
    const refusal = {
      ok: false,
      field: "repo",
      reason: "Give a public GitHub repository as owner/name, such as npryce/adr-tools, or its github.com address.",
    };
    if (typeof input !== "string") return refusal;
    const text = input.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
    const parts = text.replace(/^github\.com\//i, "").split("/");
    if (/^[^/]+\.[a-z]+\//i.test(text) && !/^github\.com\//i.test(text)) return refusal;
    if (parts.length < 2) return refusal;
    const owner = parts[0];
    const name = parts[1].replace(/\.git$/i, "");
    const valid = /^[A-Za-z0-9-]{1,39}$/.test(owner) && /^[A-Za-z0-9._-]{1,100}$/.test(name);
    return valid ? { ok: true, owner, name } : refusal;
  }

  /**
   * Say whether a file in a repository is a decision record.
   *
   * :param path: The file path inside the repository.
   * :return: True for a Markdown file in an ADR or decisions folder, or named like adr003.
   */
  static isDecisionPath(path) {
    if (!MARKDOWN.test(path) || SKIPPED_FILE.test(path)) return false;
    return DECISION_DIR.test(path) || ADR_FILE.test(path);
  }

  /**
   * Read the title, status, date and decision text of one record.
   *
   * :param markdown: The record's Markdown source.
   * :param path: Its path, used when it has no title.
   * :return: {title, status, date, decision, text}.
   */
  static parseAdr(markdown, path) {
    const { meta, body } = Decisions.splitFrontMatter(String(markdown || ""));
    const heading = body.match(/^#\s+(.+)$/m);
    const title = meta.title || (heading ? heading[1].trim() : Decisions.titleFromPath(path));
    const status = meta.status || Decisions.statusOf(body);
    const date = meta.date || (body.match(/^\s*\**date\**:?\**\s*(\d{4}-\d{2}-\d{2})/im)?.[1] ?? "");
    const decision = Decisions.decisionOf(body);
    const text = `${title}\n${decision}\n${body}`.slice(0, MAX_RANK_TEXT);
    return { title, status, date, decision, text };
  }

  /**
   * Split YAML front matter from the body, keeping simple key: value pairs.
   *
   * :param markdown: The record's source.
   * :return: {meta, body}.
   */
  static splitFrontMatter(markdown) {
    const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (!match) return { meta: {}, body: markdown };
    const meta = {};
    for (const line of match[1].split(/\r?\n/)) {
      const pair = line.match(/^(\w+):\s*(.*)$/);
      if (pair) meta[pair[1].toLowerCase()] = pair[2].trim().replace(/^['"]|['"]$/g, "");
    }
    return { meta, body: markdown.slice(match[0].length) };
  }

  /**
   * Turn a file name into a readable title.
   *
   * :param path: The file path.
   * :return: The file name without folder or extension, with dashes as spaces.
   */
  static titleFromPath(path) {
    const file = String(path || "").split("/").pop() || "";
    return file.replace(MARKDOWN, "").replace(/[-_]+/g, " ").trim();
  }

  /**
   * Read the status from a "## Status" section or a "Status: ..." line.
   *
   * :param body: The record's body.
   * :return: The status text, or "".
   */
  static statusOf(body) {
    const section = Decisions.section(body, /^#{2,3}\s*status\b.*$/im);
    const fromSection = section.split(/\r?\n/).map(Decisions.plainLine).find(Boolean);
    if (fromSection) return fromSection;
    const inline = body.match(/^\s*[-*]?\s*\**status\**\s*:\**\s*(.+)$/im);
    return inline ? Decisions.plainLine(inline[1]) : "";
  }

  /**
   * Read the decision text, or the first paragraph when there is no decision section.
   *
   * :param body: The record's body.
   * :return: At most MAX_EXCERPT characters on one line.
   */
  static decisionOf(body) {
    let text = Decisions.section(body, /^#{2,3}\s*decision( outcome)?s?\b.*$/im)
      || Decisions.section(body, /^#{2,3}\s*(proposal|outcome|resolution|chosen option)s?\b.*$/im);
    if (!text) {
      text = body.split(/\r?\n\s*\r?\n/).map((part) => part.trim()).find((part) => part && !part.startsWith("#") && !METADATA_LINE.test(part)) || "";
    }
    const oneLine = Decisions.plainText(text);
    return oneLine.length > MAX_EXCERPT ? `${oneLine.slice(0, MAX_EXCERPT - 1)}…` : oneLine;
  }

  /**
   * Markdown as plain prose: no code blocks, link targets, images or emphasis marks.
   *
   * :param markdown: A Markdown fragment.
   * :return: One line of text.
   */
  static plainText(markdown) {
    return String(markdown)
      .replace(/```[\s\S]*?(```|$)/g, " ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/^\s*[-+*]\s+(.*?)\s*$/gm, (line, item) => (/[.;:!?]$/.test(item) ? item : `${item}.`))
      .replace(/[`*_]/g, "")
      .replace(/^\s*[-+>]\s+/gm, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /**
   * Return the text under the first heading that matches, up to the next heading.
   *
   * :param body: The Markdown body.
   * :param headingPattern: A multiline pattern for the heading line.
   * :return: The section text, or "".
   */
  static section(body, headingPattern) {
    const match = headingPattern.exec(body);
    if (!match) return "";
    const rest = body.slice(match.index + match[0].length);
    const next = rest.search(/^#{1,3}\s/m);
    return (next === -1 ? rest : rest.slice(0, next)).trim();
  }

  /**
   * Strip list markers and emphasis from a line.
   *
   * :param line: One line of Markdown.
   * :return: The plain text.
   */
  static plainLine(line) {
    return String(line).replace(/^[\s>*-]+/, "").replace(/[*_`]/g, "").trim();
  }

  /**
   * The meaningful words of a text, lower case, plurals folded, in first-seen order.
   *
   * :param text: Any text.
   * :return: Unique keywords.
   */
  static keywords(text) {
    const words = String(text || "").toLowerCase().match(/[a-z0-9][a-z0-9+#.-]*[a-z0-9+#]|[a-z0-9]/g) || [];
    const seen = new Set();
    for (const raw of words) {
      const word = Decisions.fold(raw);
      if (word.length >= MIN_WORD_LENGTH && !STOP_WORDS.has(word) && !STOP_WORDS.has(raw)) seen.add(word);
    }
    return [...seen];
  }

  /**
   * Fold a simple English plural to its singular.
   *
   * :param word: A lower-case word.
   * :return: The folded word.
   */
  static fold(word) {
    if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
    if (word.length > 4 && word.endsWith("s") && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
    return word;
  }

  /**
   * A short stem of a word, so "scrapes" is found inside "Webscraping".
   *
   * :param word: A folded keyword.
   * :return: The word without a common ending, never shorter than MIN_STEM letters.
   */
  static stem(word) {
    const cut = word.replace(/(ing|ed|es|e|s)$/, "");
    return cut.length >= MIN_STEM ? cut : word;
  }

  /**
   * Keep the records that share enough keywords with the query, best first.
   *
   * :param records: Objects with title and text.
   * :param query: The proposal or topic.
   * :return: Copies of the matching records with sharedWords, titleHits and score.
   */
  static rank(records, query) {
    const wanted = Decisions.keywords(query);
    const required = Math.min(REQUIRED_SHARED, wanted.length);
    if (required === 0) return [];
    return records
      .map((record) => {
        const words = new Set(Decisions.keywords(`${record.title} ${record.text || ""}`));
        const title = String(record.title || "").toLowerCase();
        const sharedWords = wanted.filter((word) => words.has(word));
        const titleHits = wanted.filter((word) => title.includes(Decisions.stem(word))).length;
        return { ...record, sharedWords, titleHits, score: sharedWords.length + titleHits * TITLE_WEIGHT };
      })
      .filter((record) => record.sharedWords.length >= required)
      .sort((left, right) => right.score - left.score);
  }

  /**
   * Say whether a record's status means it is still the team's decision.
   *
   * :param status: The status text; empty means the record gives none.
   * :return: True when accepted or when no status is given.
   */
  static isCurrent(status) {
    const text = String(status || "").trim();
    if (!text) return true;
    if (NOT_CURRENT_STATUS.test(text)) return false;
    return CURRENT_STATUS.test(text);
  }
}
