// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Every action only reads public GitHub data, so none needs a confirmation dialog.
import { App } from "./script.js";
import { ActionSchemas } from "./js/action-schemas.js";

/**
 * Describes the site's reads as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register({ ...ActionSchemas.checkProposal(), execute: SiteActions.checkProposal });
    actions.register({ ...ActionSchemas.listDecisions(), execute: SiteActions.listDecisions });
    actions.register(SiteActions.readStateAction());
  }

  /**
   * Check a proposal with the page's own ledger, without changing the page.
   *
   * :param args: {repo, proposal}.
   * :return: The ledger's result or refusal.
   */
  static checkProposal(args) {
    return App.page.ledger.checkProposal(args.repo, args.proposal);
  }

  /**
   * List a repository's decision records with the page's own ledger.
   *
   * :param args: {repo}.
   * :return: The ledger's result or refusal.
   */
  static listDecisions(args) {
    return App.page.ledger.listDecisions(args.repo);
  }

  /**
   * Describe the read of what the visitor typed and sees on the page.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_site_state",
      description: "Read what the visitor typed in the page's check form (repository and proposal) and the result the page shows. Call it when the visitor refers to the form or to the result on the page, such as \"check what I typed\".",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
