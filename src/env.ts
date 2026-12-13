import { defineEnvVars } from '@sveltejs/kit/env';

// Every variable is optional: an unset value turns its feature off.
/** Trimmed text, or undefined when unset or blank. */
const text = (value: string | undefined) => value?.trim() || undefined;
/** A feature flag that is on only when the value is exactly "true". */
const flag = (value: string | undefined) => value === 'true';

export const variables = defineEnvVars({
  OPENPLAN3D_DATA_DIR: { schema: text, description: 'Root directory of the flat-file project store.' },
  OPENPLAN3D_MCP_TOKEN: { schema: text, description: 'Bearer token for the agent MCP endpoint. Unset closes the endpoint.' },
  OPENPLAN3D_TEST_RESET: { schema: flag, description: '"true" enables the test-only store reset endpoint.' },
  HANDOFF_UPLOADS_ENABLED: { schema: flag, description: '"true" enables capture handoff uploads.' },
  ASSISTANT_SHARES_ENABLED: { schema: flag, description: '"true" enables assistant shares.' },
  HANDOFF_BUCKET: { schema: text, description: 'Storage bucket for handoffs and assistant shares.' },
  PUBLIC_ENABLE_ANALYTICS: { public: true, schema: value => value !== 'false', description: '"false" disables analytics.' },
});
