// End-to-end boot guard: the npm bin boots with node_modules and the bundled
// .mcpb (dist/bundle.js) boots WITHOUT them, both with no credentials set (the
// deferred-config contract), and answer tools/list — what a host does at install.
import { join } from 'node:path';
import { defineServerBootSuite } from '@chrischall/mcp-utils/test';

defineServerBootSuite({
  root: join(import.meta.dirname, '..'),
  // A floor, never the exact count: parallel branches adding tools must not break it.
  minTools: 8,
  mustInclude: ['iaqualink_get_status', 'iaqualink_set_equipment', 'iaqualink_healthcheck'],
  blankEnv: ['IAQUALINK_EMAIL', 'IAQUALINK_PASSWORD'],
});
