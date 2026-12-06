import { callApi, strip, type McpServer } from "../shared";
import * as repo from "./repository";
import * as S from "./schema";

export function registerAiAgentTools(server: McpServer): void {
  server.registerTool("generate_workflow", {
    title: "Generate campaign workflow (AI)",
    description: "Use AI to generate a campaign workflow from natural language. Charges credits. Provide a prompt or structured fields.",
    inputSchema: S.generateWorkflowSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.generateWorkflow(t, strip(input, "bearer_token"))));

  server.registerTool("generate_message_preview", {
    title: "Generate message preview (AI)",
    description: "Use AI to generate a personalized message for a prospect. Charges credits. Specify channel and prompt.",
    inputSchema: S.generateMessagePreviewSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.generateMessagePreview(t, strip(input, "bearer_token"))));

  server.registerTool("suggest_campaign_ideas", {
    title: "Suggest campaign ideas (AI)",
    description: "Propose 3-8 distinct outbound campaign ideas for an audience. Charges credits (402 if insufficient); creates nothing. Returns {data: {ideas: [{title, description, instruction, play}]}} — pass an idea's instruction as generate_workflow's prompt.",
    inputSchema: S.suggestCampaignIdeasSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.suggestCampaignIdeas(t, strip(input, "bearer_token"))));

  server.registerTool("generate_step_prompt", {
    title: "Generate a campaign step prompt (AI)",
    description: "Write (or improve, with current_prompt) the instructions one campaign message step gives Max. Charges credits by usage (402 if insufficient); saves nothing. Returns {data: {prompt, grounded}} — put prompt in the step's data with update_campaign.",
    inputSchema: S.generateStepPromptSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.generateStepPrompt(t, strip(input, "bearer_token"))));
}
