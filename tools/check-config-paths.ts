import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as ImportPolicy from '@tools/lint/import-policy.mjs';
import * as Validate from '@tools/validate';
import * as Values from '@tools/values';
import ts from 'typescript';

const literal = (text: string) => !/[?*{}[\]]/u.test(text);
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : [];

function pathsOf(config: unknown, keys: ReadonlyArray<string>): string[] {
  if (Array.isArray(config)) {
    return config.flatMap((entry) => pathsOf(entry, keys));
  }
  if (!Values.isRecord(config)) {
    return [];
  }
  return Object.entries(config).flatMap(([key, value]) =>
    keys.includes(key) ? strings([value].flat()) : pathsOf(value, keys),
  );
}

function lintPaths(source: string) {
  const paths = new Set<string>();
  function visit(node: ts.Node) {
    if (
      ts.isStringLiteralLike(node) &&
      !ts.isImportDeclaration(node.parent) &&
      /^(?:\.\.?\/|(?:apps|packages|features|tools)\/)|^[\w./-]+\.(?:[mc]?[jt]sx?|json|css|ya?ml|md)$/u.test(
        node.text,
      )
    ) {
      paths.add(node.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(ts.createSourceFile('oxlint.config.ts', source, ts.ScriptTarget.Latest, true));
  return paths;
}

function targetProblems(root: string, targets: string[], observed: string[]) {
  const problems: string[] = [];
  const read = (file: string) => readFileSync(path.join(root, file), 'utf-8');
  const scan = (glob: string) => [...new Bun.Glob(glob).scanSync({ cwd: root })];
  const manifest = JSON.parse(read('package.json'));
  const defined = new Set(Object.keys(manifest.nx.targets));
  for (const glob of strings(manifest.workspaces)) {
    for (const file of scan(`${glob}/package.json`)) {
      for (const name of Object.keys(JSON.parse(read(file)).nx?.targets ?? {})) {
        defined.add(name);
      }
    }
  }
  const blocking = strings(manifest.nx.targets.checks?.dependsOn);
  for (const name of new Set([
    ...targets,
    ...blocking,
    ...strings(manifest.nx.targets['checks-fast']?.dependsOn),
  ])) {
    if (!defined.has(name)) {
      problems.push(`tools/validate.ts: missing Nx target ${name}`);
    }
  }
  for (const name of observed) {
    if (blocking.includes(name)) {
      problems.push(`tools/validate.ts: ${name} already blocks checks`);
    }
  }
  return problems;
}
export function configProblems(
  root: string,
  targets = [...Validate.validateTargets, ...Validate.checkTargets, ...Validate.observedTargets],
  observed = Validate.observedTargets,
) {
  const problems: string[] = [];
  const read = (file: string) => readFileSync(path.join(root, file), 'utf-8');
  const scan = (glob: string) => [...new Bun.Glob(glob).scanSync({ cwd: root })];
  function check(file: string, entry: string) {
    const name = entry.replace(/#.*$/u, '').replaceAll(/^!|!$/gu, '');
    if (literal(name) && !existsSync(path.join(root, name))) {
      problems.push(`${file}: missing path ${name}`);
    }
  }
  const knip = 'knip.jsonc';
  const config = Values.fields(Bun.JSONC.parse(read(knip)));
  const { workspaces, ...globalConfig } = config;
  const keys = ['entry', 'project', 'ignore', 'ignoreFiles', 'config'];
  for (const name of Object.keys(Values.fields(config['ignoreIssues']))) {
    check(knip, name);
  }
  for (const entry of pathsOf(globalConfig, keys)) {
    check(knip, entry);
  }
  for (const [workspace, options] of Object.entries(Values.fields(workspaces))) {
    const folders = literal(workspace)
      ? [workspace]
      : scan(`${workspace}/package.json`).map((file) => path.dirname(file));
    for (const folder of folders) {
      check(knip, folder);
      for (const entry of pathsOf(options, keys)) {
        check(knip, path.join(folder, entry.replace(/^!/u, '')));
      }
    }
  }
  for (const entry of lintPaths(read('oxlint.config.ts'))) {
    check('oxlint.config.ts', entry);
  }
  const registry = ImportPolicy.registryFile;
  const yaml = Bun.YAML.parse(read(registry));
  for (const entry of pathsOf(yaml, ['code', 'docs', 'files', 'file', 'path', 'paths'])) {
    if (!/[\\^$]/u.test(entry)) {
      check(registry, entry.replace(/^\//u, ''));
    }
  }
  for (const entry of pathsOf(yaml, ['packagePaths'])) {
    if (
      literal(entry) &&
      !scan('packages/*/package.json').some((file) =>
        existsSync(path.join(root, path.dirname(file), entry)),
      )
    ) {
      problems.push(`${registry}: missing package path ${entry}`);
    }
  }
  problems.push(...targetProblems(root, targets, observed));
  return problems;
}

if (import.meta.main) {
  const problems = configProblems(process.cwd());
  for (const problem of problems) {
    console.error(problem);
  }
  process.exitCode = Number(problems.length > 0);
}
