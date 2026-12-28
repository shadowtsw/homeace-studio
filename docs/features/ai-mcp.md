# AI access (MCP) and folder plans

An external AI (Claude Desktop, …) can read the folders and entries over MCP and **propose** folder plans.
It never changes anything itself: the user reviews every plan in the UI and applies or rejects it.

## Where what lives

| What | File |
| --- | --- |
| Own node HTTP server on `MCP_PORT` (default 8098, not under `/api`), stateless Streamable HTTP per request, Bearer token check, 1 MB body limit | `backend/src/ai/mcp-http.server.ts` |
| The four tools: `list_folders`, `list_entries`, `propose_folder_plan`, `get_plan_status` | `backend/src/ai/mcp-tools.ts` (`MCP_TOOLS_VERSION`) |
| Switch, token (`hac_…`, constant-time compare), last client, Supervisor host-port lookup | `backend/src/ai/mcp-access.service.ts` |
| Plans: propose (validated, all problems at once), list with live state, apply, reject | `backend/src/ai/ai-plans.service.ts`, `ai-plan.model.ts`; the pure rules (checking a proposal, an operation's state, the view, which plans are kept) in `ai-plan-rules.ts` |
| `GET/PUT /api/mcp`, `POST /api/mcp/token`, `GET /api/ai-plans`, `POST /api/ai-plans/:id/apply · /reject` | `backend/src/ai/ai.controller.ts` |
| Limits (open plans, kept plans, operations, lengths) | `backend/src/ai/ai.constants.ts` |
| Settings, as the tab "KI-Zugang" of the settings window (switch, URL, token, client config; what an AI may do, open plans) | `frontend/src/components/ai/McpSettingsPanel.vue`; switching, new token and copying with toasts in `composables/actions/useMcpActions.ts`, `McpAccessRules.vue`, `components/settings/SettingsAiTab.vue` |
| Hint above the folders, review dialog (preview, tick operations) | `frontend/src/components/ai/AiPlanHint.vue`, `AiPlanDialog.vue` with the parts `AiPlanMoveGroups.vue` (moves by target folder) and `AiPlanPreview.vue`; the three share `aiPlanDialog.css`. Ticking in `composables/useAiPlanSelection.ts`, apply/reject with toasts in `composables/actions/useAiPlanActions.ts` |
| Store and pure helpers | `frontend/src/stores/aiStore.ts`, `services/aiService.ts`, `utils/aiPlan.ts` (groups, new folders, why an operation cannot run) |

## Plans

- Operations: `renameFolder { from, to }` and `moveEntry { entityId, registryId?, entryName, to }`. Status: `open`,
  `applied`, `partial`, `rejected`. Plans are kept in `overlay.aiPlans` (at most 10 open, 30 kept).
- `propose` throws `PlanInputError` with **every** problem, so the AI can fix them in one go. A new plan
  calls `LiveService.notify()`, and the browser shows the hint at once. Folder paths follow the REST rules
  (0.18.0, Session 258): `from` / `to` at most 255 characters in the tool's schema, a `to` with a control
  character or half a character pair is a problem (core `isPlainName`), so "Übernehmen" never writes such
  a category into HA.
- `apply(planId, operationIds)`: folder renames first, then moves, using the same services as the UI
  (`CategoriesService`, `EntriesService`). One failing operation does not stop the others. Operations that
  were already true count as done.
- **Which entry a move means (0.18, Fund 137):** a plan waits for days, and its entity ID can be another entry's by
  then. So it keeps HA's own ID (`registryId`) from when it came in; when the entry under the entity ID is another
  one, the operation is `gone` like one that was deleted, and nothing of the other entry is shown or moved. Older plans
  without it are judged by the entity ID as before.

## Rules

- Access is **off** until the user switches it on. Switching on the first time creates a token, and a new
  token invalidates the old one at once. While off, the server answers "off", and a wrong token gets 401
  with `WWW-Authenticate`.
- **Only a token HomeAce made opens the access** (0.18.0, owner 17.12. on finding BE-12): a kept token
  not in the form of `createMcpToken` (`hasMcpTokenForm`; typed into the overlay by hand, a broken file)
  gets 401 for every request, the same answer as a wrong one. The compare stays constant-time and runs
  every time. Not silent: the log says it once with the way out ("Settings → AI access → Create new"),
  again after a new token; the dialog shows a warning line (`MissingNote`, `ai.tokenForeign`) above the
  token row, whose "Neu erzeugen" is the way back. The switch stays as it was. No HomeAce version ever
  wrote another form (unchanged since 0.9.0).
- In the add-on, HA maps the port only when the user sets a host port (`8098/tcp` in the app's network
  options). The dialog reads the mapped port from the Supervisor.
- The demo app has no AI access: the endpoint is never started, switching it on answers
  `403 DEMO_UNAVAILABLE`, and the settings show "In der Demo nicht verfügbar" (`isAvailable: false`). The
  local demo keeps it, for screenshots and the robot's probes ([setup.md](../setup.md#demo-app)).
- Raise `MCP_TOOLS_VERSION` when tools or their schemas change.
- An AI must never get write tools that bypass the review.
