import { join } from "./_path";
import { normalizeWindowsPath } from "./_internal";

const pathSeparators = new Set(["/", "\\", undefined]);

const normalizedAliasSymbol = Symbol.for("pathe:normalizedAlias");

const SLASH_RE = /[/\\]/;

/**
 * Normalises alias mappings, ensuring that more specific aliases are resolved before less specific ones.
 * This function also ensures that aliases do not resolve to themselves cyclically.
 *
 * @param _aliases - A set of alias mappings where each key is an alias and its value is the actual path it points to.
 * @returns a set of normalised alias mappings.
 */
export function normalizeAliases(_aliases: Record<string, string>) {
  if ((_aliases as any)[normalizedAliasSymbol]) {
    return _aliases;
  }

  // Sort aliases from specific to general (ie. fs/promises before fs)
  const aliases = Object.fromEntries(
    Object.entries(_aliases).sort(([a], [b]) => _compareAliases(a, b)),
  );

  // Resolve alias values in relation to each other
  for (const key in aliases) {
    // Values already produced for this key. Revisiting one means the chain cycles.
    const seen = new Set<string | undefined>([aliases[key]]);
    // Suffix left after each alias was applied. If the same alias matches again and the
    // earlier suffix is still the tail, the chain keeps growing and cannot terminate.
    const appliedRests = new Map<string, string[]>();
    let changed = true;
    while (changed) {
      changed = false;
      for (const alias in aliases) {
        // don't resolve a more specific alias with regard to a less specific one
        if (
          !alias ||
          alias === key ||
          (key.startsWith(alias) &&
            (hasTrailingSlash(alias) || pathSeparators.has(key[alias.length])))
        ) {
          continue;
        }

        const value = aliases[key];
        if (
          value?.startsWith(alias) &&
          (hasTrailingSlash(alias) || pathSeparators.has(value[alias.length]))
        ) {
          const rest = value.slice(alias.length);
          const target = aliases[alias];
          // keep the path boundary when the alias ends with a slash
          const needsSlash =
            rest &&
            target &&
            hasTrailingSlash(alias) &&
            !hasTrailingSlash(target) &&
            rest[0] !== "/";
          const next = target + (needsSlash ? "/" : "") + rest;
          const rests = appliedRests.get(alias);
          // A longer alias that matches the new value can still end the chain
          const matchedByLongerAlias = Object.keys(aliases).some(
            (other) =>
              other.length > alias.length &&
              next.startsWith(other) &&
              (hasTrailingSlash(other) || pathSeparators.has(next[other.length])),
          );
          if (
            !matchedByLongerAlias &&
            rests?.some(
              (prev) =>
                rest.length > prev.length &&
                rest.endsWith(prev) &&
                (prev === "" ||
                  pathSeparators.has(prev[0]) ||
                  pathSeparators.has(rest[rest.length - prev.length - 1])),
            )
          ) {
            continue;
          }
          if (seen.has(next)) {
            continue;
          }
          seen.add(next);
          if (rests) {
            rests.push(rest);
          } else {
            appliedRests.set(alias, [rest]);
          }
          aliases[key] = next;
          changed = true;
          // aliases are sorted from most to least specific, so restart with the new value
          break;
        }
      }
    }
  }

  Object.defineProperty(aliases, normalizedAliasSymbol, {
    value: true,
    enumerable: false,
  });
  return aliases;
}

/**
 * Resolves a path string to its alias if applicable, otherwise returns the original path.
 * This function normalises the path, resolves the alias and then joins it to the alias target if necessary.
 *
 * @param path - The path string to resolve.
 * @param aliases - A set of alias mappings to use for resolution.
 * @returns the resolved path as a string.
 */
export function resolveAlias(path: string, aliases: Record<string, string>) {
  const _path = normalizeWindowsPath(path);
  aliases = normalizeAliases(aliases);
  for (const [alias, to] of Object.entries(aliases)) {
    if (!_path.startsWith(alias)) {
      continue;
    }

    // Strip trailing slash from alias for check
    const _alias = hasTrailingSlash(alias) ? alias.slice(0, -1) : alias;

    if (hasTrailingSlash(_path[_alias.length])) {
      return join(to, _path.slice(alias.length));
    }
  }
  return _path;
}

/**
 * Resolves a path string to its possible alias.
 *
 * Returns an array of possible alias resolutions (could be empty), sorted by specificity (longest first).
 */
export function reverseResolveAlias(path: string, aliases: Record<string, string>): string[] {
  const _path = normalizeWindowsPath(path);
  aliases = normalizeAliases(aliases);

  const matches: string[] = [];

  for (const [to, alias] of Object.entries(aliases)) {
    if (!_path.startsWith(alias)) {
      continue;
    }

    // Strip trailing slash from alias for check
    const _alias = hasTrailingSlash(alias) ? alias.slice(0, -1) : alias;

    if (hasTrailingSlash(_path[_alias.length])) {
      matches.push(join(to, _path.slice(alias.length)));
    }
  }

  // Sort by length, longest (more specific) first
  return matches.sort((a, b) => b.length - a.length);
}

/**
 * Extracts the filename from a given path, excluding any directory paths and the file extension.
 *
 * @param path - The full path of the file from which to extract the filename.
 * @returns the filename without the extension, or `undefined` if the filename cannot be extracted.
 */
export function filename(path: string) {
  const base = path.split(SLASH_RE).pop();

  if (!base) {
    return undefined;
  }

  const separatorIndex = base.lastIndexOf(".");

  if (separatorIndex <= 0) {
    return base;
  }

  return base.slice(0, separatorIndex);
}

// --- internals ---

function _compareAliases(a: string, b: string) {
  return b.split("/").length - a.split("/").length;
}

// Returns true if path ends with a slash or **is empty**
function hasTrailingSlash(path = "/") {
  const lastChar = path[path.length - 1];
  return lastChar === "/" || lastChar === "\\";
}
