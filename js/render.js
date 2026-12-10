// Draws a ledger result into the page with DOM methods only, never innerHTML:
// titles, excerpts and issue names come from other people's repositories.

const STAMPS = {
  already_decided: { label: "Decided", tone: "decided" },
  related: { label: "Related", tone: "related" },
  no_match: { label: "No record", tone: "none" },
};

/**
 * Renders results.
 */
export class Render {
  /**
   * Create an element with a class and text.
   *
   * :param doc: The document.
   * :param tag: The tag name.
   * :param className: Its class, or "".
   * :param text: Its text, or "".
   * :return: The element.
   */
  static el(doc, tag, className = "", text = "") {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  /**
   * A link that opens GitHub in a new tab.
   *
   * :param doc: The document.
   * :param url: An https://github.com address.
   * :param text: The link text.
   * :return: The anchor, or a span when the address is not GitHub's.
   */
  static link(doc, url, text) {
    if (!/^https:\/\/github\.com\//.test(String(url))) return Render.el(doc, "span", "", text);
    const anchor = Render.el(doc, "a", "", text);
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    return anchor;
  }

  /**
   * Show that a check is running.
   *
   * :param panel: The result panel.
   * :param repo: What the visitor typed.
   */
  static loading(panel, repo) {
    panel.replaceChildren(Render.el(panel.ownerDocument, "p", "result-loading", `Reading the record of ${String(repo).trim() || "the repository"}…`));
  }

  /**
   * Show a result or a refusal.
   *
   * :param panel: The result panel.
   * :param result: The ledger's result.
   */
  static result(panel, result) {
    const doc = panel.ownerDocument;
    if (!result.ok) {
      panel.replaceChildren(Render.el(doc, "p", "result-refusal", result.reason));
      return;
    }
    const stamp = STAMPS[result.verdict];
    const head = Render.el(doc, "header", "result-head");
    const stampEl = Render.el(doc, "p", `stamp stamp-${stamp.tone}`, stamp.label);
    const caption = Render.el(doc, "div", "result-caption");
    caption.append(Render.link(doc, result.url, result.repo), Render.el(doc, "p", "", result.note));
    head.append(stampEl, caption);
    panel.replaceChildren(head);
    if (result.records.length) panel.append(Render.section(doc, "Decision records", result.records.map((record) => Render.record(doc, record))));
    if (result.issues.length) panel.append(Render.section(doc, "Closed as not planned", result.issues.map((issue) => Render.issue(doc, issue))));
  }

  /**
   * One short sentence for a screen reader, so it hears the verdict without the whole list.
   *
   * :param result: The ledger's result.
   * :return: The sentence.
   */
  static summary(result) {
    if (!result.ok) return result.reason;
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const found = `${count(result.records.length, "decision record", "decision records")} and ${count(result.issues.length, "issue", "issues")} closed as not planned.`;
    return `${STAMPS[result.verdict].label}: ${result.repo}. ${result.note} ${found}`;
  }

  /**
   * A titled list.
   *
   * :param doc: The document.
   * :param title: The heading.
   * :param items: The list items.
   * :return: The section.
   */
  static section(doc, title, items) {
    const section = Render.el(doc, "section", "entries");
    const list = Render.el(doc, "ol", "entry-list");
    list.append(...items);
    section.append(Render.el(doc, "h3", "", title), list);
    return section;
  }

  /**
   * One decision record.
   *
   * :param doc: The document.
   * :param record: The record.
   * :return: The list item.
   */
  static record(doc, record) {
    const item = Render.el(doc, "li", `entry ${record.current ? "is-current" : "is-old"}`);
    const meta = Render.el(doc, "p", "entry-meta");
    meta.append(Render.el(doc, "span", "status", record.status || "No status given"));
    if (record.date) meta.append(Render.el(doc, "span", "", record.date));
    meta.append(Render.el(doc, "span", "path", record.path));
    item.append(Render.link(doc, record.url, record.title), meta);
    if (record.decision) item.append(Render.el(doc, "blockquote", "", record.decision));
    item.append(Render.shared(doc, record.sharedWords));
    return item;
  }

  /**
   * One issue closed as not planned.
   *
   * :param doc: The document.
   * :param issue: The issue.
   * :return: The list item.
   */
  static issue(doc, issue) {
    const item = Render.el(doc, "li", "entry is-current");
    const meta = Render.el(doc, "p", "entry-meta");
    meta.append(Render.el(doc, "span", "status", "Closed as not planned"), Render.el(doc, "span", "", issue.closed));
    item.append(Render.link(doc, issue.url, `#${issue.number} ${issue.title}`), meta, Render.shared(doc, issue.sharedWords));
    return item;
  }

  /**
   * The words a match shares with the proposal.
   *
   * :param doc: The document.
   * :param words: The shared words.
   * :return: A paragraph of word marks.
   */
  static shared(doc, words) {
    const line = Render.el(doc, "p", "shared", "Matched on ");
    for (const word of words || []) line.append(Render.el(doc, "mark", "", word));
    return line;
  }
}
