// The page: a form that checks a proposal against a public repository's decisions.
// The assistant's site actions call the same page object, so both share one ledger
// (and its cache) and one set of rules.
import { Ledger } from "./js/ledger.js";
import { Render } from "./js/render.js";

/**
 * The page's state and operations.
 */
class Page {
  /**
   * :param doc: The page's document.
   */
  constructor(doc) {
    this.doc = doc;
    this.ledger = new Ledger();
    this.lastResult = null;
  }

  /**
   * Wire the form and the example buttons.
   */
  start() {
    const form = this.doc.querySelector("#check-form");
    form?.addEventListener("submit", (event) => {
      event.preventDefault();
      this.submitForm();
    });
    for (const button of this.doc.querySelectorAll("[data-example-repo]")) {
      button.addEventListener("click", () => {
        this.field("repo").value = button.dataset.exampleRepo;
        this.field("proposal").value = button.dataset.exampleProposal;
        this.submitForm();
      });
    }
    this.nestRuntimeAsides();
  }

  /**
   * The assistant runtime draws its side panels as <aside>, inside this page's <main>.
   * A complementary landmark must not sit inside another landmark, so make each one a
   * region, named by its own heading where it has one. The runtime may redraw its
   * panels, so this keeps watching the assistant.
   */
  nestRuntimeAsides() {
    const app = this.doc.querySelector("#agent-app");
    if (!app || typeof MutationObserver !== "function") return;
    const mark = () => {
      for (const aside of app.querySelectorAll("aside:not([role])")) {
        aside.setAttribute("role", "region");
        const heading = aside.querySelector("h3")?.textContent.trim();
        if (heading && !aside.hasAttribute("aria-label")) aside.setAttribute("aria-label", heading);
      }
    };
    mark();
    new MutationObserver(mark).observe(app, { childList: true, subtree: true });
  }

  /**
   * One of the form's fields.
   *
   * :param name: "repo" or "proposal".
   * :return: The input element.
   */
  field(name) {
    return this.doc.querySelector(`#${name}`);
  }

  /**
   * Check what the form holds and show the result.
   */
  async submitForm() {
    const repo = this.field("repo").value;
    const proposal = this.field("proposal").value;
    for (const name of ["repo", "proposal"]) this.field(name).setCustomValidity("");
    const result = await this.check(repo, proposal);
    if (!result.ok && result.field && this.field(result.field)) {
      this.field(result.field).setCustomValidity(result.reason);
      this.field(result.field).reportValidity();
    }
  }

  /**
   * Check a proposal and show the result where the form's results go.
   *
   * :param repo: "owner/name" or a github.com address.
   * :param proposal: The idea.
   * :return: The ledger's result.
   */
  async check(repo, proposal) {
    const panel = this.doc.querySelector("#result");
    const status = this.doc.querySelector("#result-status");
    panel.setAttribute("aria-busy", "true");
    Render.loading(panel, repo);
    if (status) status.textContent = panel.textContent;
    let result;
    try {
      result = await this.ledger.checkProposal(repo, proposal);
    } catch (error) {
      result = { ok: false, reason: `Something went wrong while reading GitHub: ${error instanceof Error ? error.message : "unknown error"}.` };
    }
    this.lastResult = result;
    Render.result(panel, result);
    panel.removeAttribute("aria-busy");
    if (status) status.textContent = Render.summary(result);
    return result;
  }

  /**
   * What the page shows now, as plain data.
   *
   * :return: The form's values and the result on the page.
   */
  getState() {
    const result = this.lastResult;
    return {
      form: { repo: this.field("repo")?.value ?? "", proposal: this.field("proposal")?.value ?? "" },
      shownResult: result ? structuredClone(result) : null,
      source: "Public GitHub data only: decision records (ADRs) and issues closed as not planned.",
      partners: [this.partnerLink("LicenseLedger", "license-ledger-link", "Licenses and known vulnerabilities (CVEs) of a repository's dependencies.")],
    };
  }

  /**
   * Describe a partner site from its link on the page, so the agent can point to it.
   *
   * :param name: The partner's name.
   * :param id: The id of the partner's link on the page.
   * :param answers: What the partner answers, in one sentence.
   * :return: {name, url, answers}, with url "" when the page has no such link.
   */
  partnerLink(name, id, answers) {
    return { name, url: this.doc.querySelector(`#${id}`)?.href ?? "", answers };
  }
}

/**
 * Holds the page object, created once.
 */
export class App {
  static page = new Page(globalThis.document);
}

if (typeof document !== "undefined" && document.querySelector?.("#check-form")) {
  App.page.start();
}
