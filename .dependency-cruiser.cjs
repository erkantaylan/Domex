// The settings for `bun run check:cycles`. It fails when files import each other in a circle,
// like a.ts -> b.ts -> a.ts, even through type-only imports or a longer loop.
// Who may import whom is a different check: src/imports.test.ts.
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      comment: "Files that import each other in a circle. Move what they share into a third file that both import.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    // dependency-cruiser can't use TypeScript 7.0 to read the files yet, so swc reads them instead.
    // swc reads the TypeScript as written, so `import type` counts too: a circle of types is
    // still a circle in the design.
    parser: "swc",
    doNotFollow: { path: "node_modules" },
  },
};
