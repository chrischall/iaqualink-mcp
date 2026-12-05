import { defineFleetConfig } from '@chrischall/mcp-utils/test/vitest';

export default defineFleetConfig({
  // index.ts (the stdio bootstrap) is outside coverage100; tests/server-boot.test.ts
  // exercises it end-to-end against the built artifacts.
  coverage100: true,
  // The server-boot test spawns the built artifacts; give it room.
  test: { testTimeout: 30_000 },
});
