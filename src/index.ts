import * as _path from "./_path";

export * from "./_path";

type NodePath = typeof import("node:path");

/**
 * The platform-specific file delimiter.
 *
 * Equals to `";"` in windows and `":"` in all other platforms.
 */
export const delimiter: ";" | ":" = /* @__PURE__ */ (() =>
  globalThis.process?.platform === "win32" ? ";" : ":")();

// Mix namespaces without side-effects of object to allow tree-shaking

const mix = (del: ";" | ":" = delimiter) => {
  const ns = { ..._path, delimiter: del };
  Object.defineProperties(ns, {
    posix: {
      get: () => posix,
      enumerable: true,
      configurable: true,
    },
    win32: {
      get: () => win32,
      enumerable: true,
      configurable: true,
    },
  });
  return ns as unknown as NodePath;
};

export const posix = /* @__PURE__ */ mix(":") as NodePath["posix"];

export const win32 = /* @__PURE__ */ mix(";") as NodePath["win32"];

export default posix as NodePath;
