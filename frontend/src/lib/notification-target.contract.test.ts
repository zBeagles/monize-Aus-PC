import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';

/**
 * A notification's `target` is a claim about the app's route tree that nothing
 * else checks.
 *
 * It has already been wrong. A BILL_DUE notification shipped with
 * `/scheduled-transactions/<id>`, which is not a route -- and because a stored
 * target WINS over the client's type table, the fix for "the bell should know
 * where to go" replaced a working destination with the not-found page.
 */

const APP_DIR = resolve(__dirname, '../app');

const BACKEND_SRC = resolve(__dirname, '../../../backend/src');

// ---------------------------------------------------------------------------
// Every target a producer writes must resolve to a route
// ---------------------------------------------------------------------------

/** A backend file's contents with comments blanked, so prose cannot declare a target. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

function backendFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return backendFiles(path);
    if (!path.endsWith('.ts') || path.endsWith('.spec.ts')) return [];
    return [path];
  });
}

/**
 * The object literal enclosing `index`, found by walking out to the nearest
 * unmatched `{` and back in to its `}`.
 *
 * Scanning for `target:` alone is not an option: `target` is an ordinary word in
 * this codebase (class-validator's `target: object.constructor`, the GEM
 * strategy's composition target), so the anchor has to be the thing that makes a
 * literal a notification -- its `type: NotificationType.X`.
 */
function enclosingObject(source: string, index: number): string {
  let depth = 0;
  let start = index;
  while (start > 0) {
    const char = source[start];
    if (char === '}') depth += 1;
    else if (char === '{') {
      if (depth === 0) break;
      depth -= 1;
    }
    start -= 1;
  }
  depth = 0;
  let end = start;
  while (end < source.length) {
    const char = source[end];
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
    end += 1;
  }
  return source.slice(start, end + 1);
}

interface ProducedTarget {
  file: string;
  /** The route pattern, with each `${...}` collapsed to one dynamic segment. */
  target: string | null;
  /** The raw text when it is not a string literal, so the report can name it. */
  unverifiable?: string;
}

/**
 * Every notification a backend producer builds, with the target it asks for.
 *
 * A target that is not a string literal is reported rather than skipped: the
 * route claim is then unverifiable from here, and silently passing it would let
 * the next invented route through the way the first one got through.
 */
function producedTargets(): ProducedTarget[] {
  const found: ProducedTarget[] = [];
  for (const file of backendFiles(BACKEND_SRC)) {
    const source = stripComments(readFileSync(file, 'utf8'));
    for (const marker of source.matchAll(/type:\s*NotificationType\.[A-Z_]+/g)) {
      const literal = enclosingObject(source, marker.index ?? 0);
      const target = /(?:^|[\s,{])target:\s*([^\n]*)/.exec(literal);
      if (!target) continue;
      const value = target[1].trim().replace(/,$/, '');
      const quoted = /^(?:`([^`]*)`|"([^"]*)"|'([^']*)')$/.exec(value);
      if (!quoted) {
        found.push({
          file: file.slice(BACKEND_SRC.length + 1),
          target: null,
          unverifiable: value.slice(0, 80),
        });
        continue;
      }
      const path = quoted[1] ?? quoted[2] ?? quoted[3];
      found.push({
        file: file.slice(BACKEND_SRC.length + 1),
        target: path.replace(/\$\{[^}]*\}/g, ':param'),
      });
    }
  }
  return found;
}

/**
 * Whether a path pattern resolves to a page in the App Router, matching a
 * literal segment to a directory of that name and `:param` to a `[...]` one.
 */
function routeExists(pattern: string): boolean {
  const segments = pattern.split('?')[0].split('#')[0].split('/').filter(Boolean);
  let dir = APP_DIR;
  for (const segment of segments) {
    if (!existsSync(dir)) return false;
    const entries = readdirSync(dir).filter((entry) =>
      statSync(join(dir, entry)).isDirectory(),
    );
    const match =
      segment === ':param'
        ? entries.find((entry) => entry.startsWith('['))
        : entries.find((entry) => entry === segment);
    if (!match) return false;
    dir = join(dir, match);
  }
  return existsSync(join(dir, 'page.tsx'));
}

describe('every notification target resolves to a route', () => {
  const targets = producedTargets();

  it('finds the targets it is meant to check', () => {
    // A regex that stops matching, or a producer that stops writing targets,
    // would otherwise make the assertion below trivially true.
    expect(targets.length).toBeGreaterThan(0);
  });

  it('recognises the app router tree it checks against', () => {
    expect(routeExists('/bills')).toBe(true);
    expect(routeExists('/budgets/:param')).toBe(true);
    expect(routeExists('/scheduled-transactions/:param')).toBe(false);
  });

  it('resolves every produced target', () => {
    const broken = targets
      .filter(({ target }) => target !== null && !routeExists(target))
      .map(({ file, target }) => `${file}: ${target}`);
    expect(broken).toEqual([]);
  });

  it('leaves no target it cannot check', () => {
    // A target built from a variable is a route claim this test cannot read, and
    // skipping it quietly is how the first invented route reached production.
    // Inline it, or state the reason here.
    const unverifiable = targets
      .filter((entry) => entry.unverifiable !== undefined)
      .map(({ file, unverifiable }) => `${file}: ${unverifiable}`);
    expect(unverifiable).toEqual([]);
  });
});
