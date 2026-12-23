import { describe, expect, it } from "vitest";

import { normalizeAliases, filename, resolveAlias, reverseResolveAlias } from "../src/utils";

describe("alias", () => {
  const _aliases = {
    "@foo/bar": "@foo/bar/dist/index.mjs",
    "@foo/bar/utils": "@foo/bar/dist/utils.mjs",
    "@": "/root",
    bingpot: "@/bingpot/index.ts",
    test: "@bingpot/index.ts",
    "~": "/root/index.js",
    "~/": "/src",
    "~win": "C:/root/index.js",
    "~win/": "C:/src",
  };
  const aliases = normalizeAliases(_aliases);

  it("normalizeAliases", () => {
    expect(aliases).toMatchInlineSnapshot(`
      {
        "@": "/root",
        "@foo/bar": "@foo/bar/dist/index.mjs",
        "@foo/bar/utils": "@foo/bar/dist/utils.mjs",
        "bingpot": "/root/bingpot/index.ts",
        "test": "@bingpot/index.ts",
        "~": "/root/index.js",
        "~/": "/src",
        "~win": "C:/root/index.js",
        "~win/": "C:/src",
      }
    `);
  });

  describe("resolveAlias", () => {
    for (const [from, to] of Object.entries(aliases)) {
      it(from, () => {
        expect(resolveAlias(from, aliases)).toBe(to);
      });
    }
    it("respects path separators", () => {
      const aliases = {
        "~": "/root",
        "~assets": "/root/some/dir",
      };
      expect(resolveAlias("~assets/smth.jpg", aliases)).toMatchInlineSnapshot(
        '"/root/some/dir/smth.jpg"',
      );
    });
    it("unchanged", () => {
      expect(resolveAlias("foo/bar.js", aliases)).toBe("foo/bar.js");
      expect(resolveAlias("./bar.js", aliases)).toBe("./bar.js");
    });
    it("respect ending with /", () => {
      expect(resolveAlias("~/foo/bar", aliases)).toBe("/src/foo/bar");
      expect(resolveAlias("~win/foo/bar", aliases)).toBe("C:/src/foo/bar");
    });
    it("resolves distinct aliases sharing a name prefix", () => {
      const prefixed = {
        app: "/project/src",
        appConfig: "app/config",
        "~": "/project/src",
        "~assets": "~/assets",
        "@foo": "/root",
        "@foo/bar": "@foo/bar/dist/index.mjs",
      };
      const normalized = normalizeAliases(prefixed);
      expect(normalized.appConfig).toBe("/project/src/config");
      expect(normalized["~assets"]).toBe("/project/src/assets");
      expect(normalized["@foo/bar"]).toBe("@foo/bar/dist/index.mjs");
      expect(resolveAlias("appConfig/settings.ts", prefixed)).toBe(
        "/project/src/config/settings.ts",
      );
      expect(resolveAlias("~assets/logo.png", prefixed)).toBe("/project/src/assets/logo.png");
    });
    it("prefers a trailing-slash alias over its sibling without the slash", () => {
      const withTrailing = {
        app: "/project/index.js",
        "app/": "/project/src",
        appConfig: "app/config",
      };
      const normalized = normalizeAliases(withTrailing);
      expect(normalized.appConfig).toBe("/project/src/config");
      expect(resolveAlias("appConfig/settings.ts", withTrailing)).toBe(
        "/project/src/config/settings.ts",
      );
      expect(resolveAlias("app/config/settings.ts", withTrailing)).toBe(
        "/project/src/config/settings.ts",
      );
    });
    it("resolves chained aliases independently of key order", () => {
      const orders = [
        { appConfig: "app/config", root: "/root", app: "root/src" },
        { root: "/root", app: "root/src", appConfig: "app/config" },
        { app: "root/src", appConfig: "app/config", root: "/root" },
        { appConfig: "app/config", app: "root/src", root: "/root" },
      ];
      for (const aliases of orders) {
        expect(normalizeAliases(aliases).appConfig).toBe("/root/src/config");
        expect(resolveAlias("appConfig/settings.ts", aliases)).toBe("/root/src/config/settings.ts");
      }
    });
    it("resolves chained aliases through a trailing-slash alias", () => {
      const aliases = { "app/": "root/src", root: "/root", appConfig: "app/config" };
      expect(normalizeAliases(aliases).appConfig).toBe("/root/src/config");
    });
    it("keeps empty alias targets relative", () => {
      const aliases = { "app/": "", appConfig: "app/config" };
      expect(normalizeAliases(aliases).appConfig).toBe("config");
      expect(resolveAlias("appConfig/x", aliases)).toBe("config/x");
    });
    it("reuses an alias with a different suffix without treating it as a cycle", () => {
      const aliases = {
        "out/file": "a/c",
        a: "b",
        "b/c": "a/d",
        "b/d": "/root",
      };
      expect(resolveAlias("out/file", aliases)).toBe("/root");
      expect(
        resolveAlias("out/file", {
          "b/c": "a/d",
          "out/file": "a/c",
          a: "b",
          "b/d": "/root",
        }),
      ).toBe("/root");
    });
    it("follows a growing chain that ends at a longer alias", () => {
      const aliases = {
        "out/file": "a/z",
        a: "b/x",
        b: "a/y",
        "b/x/y/x/z": "/root",
      };
      expect(resolveAlias("out/file", aliases)).toBe("/root");
    });
    it("terminates when a cycle keeps adding suffixes", () => {
      const aliases = { "out/file": "a/z", a: "b/x", b: "a/y" };
      expect(normalizeAliases(aliases)["out/file"]).toBe("a/y/x/z");
    });
    it("follows chains where a target starts with the alias name", () => {
      expect(
        resolveAlias("out/file", {
          "out/file": "start",
          start: "a/x",
          a: "abc",
          abc: "/root",
        }),
      ).toBe("/root/x");
      expect(
        resolveAlias("out/file", {
          "out/file": "start",
          start: "a/x",
          a: "a/b",
          "a/b/x": "/root",
        }),
      ).toBe("/root");
    });
    it("terminates when alias values reference each other cyclically", () => {
      expect(normalizeAliases({ a: "b/x", b: "a/y", c: "a/z" })).toEqual({
        a: "a/y/x",
        b: "a/y/x/y",
        c: "a/y/x/z",
      });
      expect(normalizeAliases({ a: "b", b: "a" })).toEqual({ a: "a", b: "a" });
      expect(normalizeAliases({ "out/file": "a/z", "a/x": "a/x", a: "a/x" })).toEqual({
        "out/file": "a/x/z",
        "a/x": "a/x",
        a: "a/x",
      });
      expect(normalizeAliases({ "out/file": "a/z", "a/x": "a/x/w", a: "a/x" })).toBeDefined();
    });
  });

  describe("reverseResolveAlias", () => {
    const overrides = {
      "/root/bingpot/index.ts": ["@/bingpot/index.ts", "bingpot"],
      "/root/index.js": ["@/index.js", "~"],
    };
    for (const [to, from] of Object.entries(aliases)) {
      const expected = overrides[from as keyof typeof overrides] || [to];
      it(`reverseResolveAlias("${from}")`, () => {
        expect(reverseResolveAlias(from, aliases)).toMatchObject(expected);
      });
    }

    it("respects path separators", () => {
      const aliases = {
        "~": "/root",
        "~assets": "/root/some/assets",
      };
      expect(reverseResolveAlias("/root/some/assets/smth.jpg", aliases)).toMatchObject([
        "~/some/assets/smth.jpg",
        "~assets/smth.jpg",
      ]);
    });

    it("no match", () => {
      expect(reverseResolveAlias("foo/bar.js", aliases)).toMatchObject([]);
      expect(reverseResolveAlias("./bar.js", aliases)).toMatchObject([]);
    });

    it("respect ending with /", () => {
      expect(reverseResolveAlias("/src/foo/bar", aliases)).toMatchObject(["~/foo/bar"]);
      expect(reverseResolveAlias("C:/src/foo/bar", aliases)).toMatchObject(["~win/foo/bar"]);
    });
  });
});

describe("filename", () => {
  const files = {
    // POSIX
    "test.html": "test",
    "/temp/myfile.html": "myfile",
    "./myfile.html": "myfile",
    "/Users/john.doe/foo/myFile.js": "myFile",
    "/Users/john.doe/foo/myFile": "myFile",
    "./.hidden/myFile.ts": "myFile",
    "./.hidden/myFile": "myFile",
    "/temp/.gitignore": ".gitignore",
    "./foo.bar.baz.js": "foo.bar.baz",

    // Windows
    "C:\\temp\\": undefined,
    "C:\\temp\\myfile.html": "myfile",
    "\\temp\\myfile.html": "myfile",
    ".\\myfile.html": "myfile",
    ".\\john.doe\\myfile.js": "myfile",
    ".\\john.doe\\myfile": "myfile",
    ".\\.hidden\\myfile.js": "myfile",
    ".\\.hidden\\myfile": "myfile",
    "C:\\temp\\.gitignore": ".gitignore",
    "C:\\temp\\foo.bar.baz.js": "foo.bar.baz",
  };
  for (const file in files) {
    it(file, () => {
      expect(filename(file)).toEqual(files[file as keyof typeof files]);
    });
  }
});
