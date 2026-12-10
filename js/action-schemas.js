// The two shared reads, described once. The page's site actions and the bridge that other
// agent sites call both use these descriptions, so the network's instructions fit both.

const REPO = {
  type: "string",
  minLength: 3,
  maxLength: 200,
  description: "Public GitHub repository as owner/name, such as npryce/adr-tools, or its github.com address, from the visitor.",
};

/**
 * Names, descriptions and input schemas of the shared reads.
 */
export class ActionSchemas {
  /**
   * :return: The check_proposal definition without execute.
   */
  static checkProposal() {
    return {
      name: "check_proposal",
      description: "Check whether a public GitHub repository's maintainers already decided on a proposal. Reads its decision records (ADRs) and its issues closed as not planned. Returns verdict (already_decided, related or no_match), the matching records with status, date, decision text and link, the matching issues with links, and a note. Changes nothing. Call it for any question about whether something was decided, rejected or chosen in a repository.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["repo", "proposal"],
        properties: {
          repo: REPO,
          proposal: {
            type: "string",
            minLength: 1,
            maxLength: 500,
            description: "The idea in a few plain words with its specific names, such as \"switch packages to default exports\".",
          },
        },
      },
    };
  }

  /**
   * :return: The list_decisions definition without execute.
   */
  static listDecisions() {
    return {
      name: "list_decisions",
      description: "List every decision record (ADR) in a public GitHub repository, with title, status, whether it is current, date, decision text and link. Changes nothing. Call it when the visitor asks what a repository has decided in general, not about one idea.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["repo"],
        properties: { repo: REPO },
      },
    };
  }
}
