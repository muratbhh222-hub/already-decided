// The reads this site shares with other agent sites, through its action bridge.
// When another site's assistant calls this site, the bridge loads this file in a hidden
// frame on this site's origin, which has no page. Both reads return only public GitHub
// data, which anyone can read without a login, so every site may call them.
import { Ledger } from "../js/ledger.js";
import { ActionSchemas } from "../js/action-schemas.js";

/**
 * Shares this site's two reads with every agent site that calls its network.
 */
class BridgeActions {
  /**
   * Every site on the web: both reads return only public GitHub data.
   */
  static EVERY_SITE = ["*"];

  /**
   * One ledger per frame, so repeated calls reuse what was read.
   */
  static ledger = new Ledger();

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register({
      ...ActionSchemas.checkProposal(),
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      execute: (args) => BridgeActions.ledger.checkProposal(args.repo, args.proposal),
    });
    actions.register({
      ...ActionSchemas.listDecisions(),
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      execute: (args) => BridgeActions.ledger.listDecisions(args.repo),
    });
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
