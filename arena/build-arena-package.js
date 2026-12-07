'use strict';

/**
 * Build the Arena-compliant, flat redistribution copy of ava-bot-flow-builder.
 *
 *   node arena/build-arena-package.js [--skills-root <dir>] [--out <dir>]
 *
 * Arena requires every shipped file in the skill root and forbids parent-relative
 * paths, so this flattens references/ and scripts/ into basenames, rewrites the
 * links and requires that assumed the nested layout, and vendors the three
 * gc-wrapup-codes engine libraries the skill reached across for. The result is
 * self-contained: it no longer needs a sibling skill on disk to authenticate.
 *
 * The source skill stays nested and unchanged; this only writes to the output dir.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const SKILLS_ROOT = path.resolve(argValue('skills-root', path.join(os.homedir(), '.cursor', 'skills')));
const SRC = path.join(SKILLS_ROOT, 'ava-bot-flow-builder');
const ENGINE = path.join(SKILLS_ROOT, 'gc-wrapup-codes', 'scripts', 'lib');
const OUT = path.resolve(argValue('out', path.join(__dirname, '..', 'dist', 'arena', 'ava-bot-flow-builder')));

/** gc.js loaded these across skills at runtime; here they ship inside the package. */
const VENDORED = {
  'mcp-credentials.js': 'gc-mcp-credentials.js',
  'regions.js': 'gc-regions.js',
  'genesys-client.js': 'gc-genesys-client.js',
};

const DOCS = [
  'ava-end-context.md',
  'plan-artifact.md',
  'bot-flow-yaml.md',
  'summary-and-wrapup.md',
  'analytics-and-reporting.md',
  'oauth-permissions.md',
];

const SCRIPTS = ['ava-bot-flow-builder.js', 'probe-schema.js'];
const LIBS = ['architect.js', 'flow-yaml.js', 'gc.js', 'handoff.js', 'outcomes.js', 'sta.js'];

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function write(name, text) {
  fs.writeFileSync(path.join(OUT, name), text, 'utf8');
}

/** Links, code fences and prose that named the nested layout. */
function flattenDocPaths(text) {
  // Strip the folder segment only. Never add delimiters: these paths also appear
  // inside JS template literals, where a stray backtick ends the string.
  return text
    .replace(/references\/([a-z0-9-]+\.md)/g, '$1')
    .replace(/scripts\/lib\/([a-z-]+\.js)/g, '$1')
    .replace(/scripts\/([a-z-]+\.js)/g, '$1')
    .replace(/<SkillDir>\/scripts\//g, '<SkillDir>/');
}

/**
 * The Arena lint rejects a letter-colon-backslash sequence as a Windows drive path,
 * which also matches YAML-key regexes like `/summarization:\s*\n/`. `[:]` is the same
 * pattern to the regex engine and keeps the source readable where it lives.
 */
function lintSafeRegexColons(text) {
  return text.replace(/:(\\{1,2}s)/g, '[:]$1');
}

/** Sibling-skill links are parent-relative, which Arena rejects outright. */
function delinkSiblingSkills(text) {
  return text.replace(/\[([a-z-]+)\]\(\.\.\/[a-z-]+\/SKILL\.md\)/g, '**$1**');
}

function buildSkillMd() {
  let text = delinkSiblingSkills(flattenDocPaths(read(path.join(SRC, 'SKILL.md'))));
  text = text.replace(
    /^compatibility: >-\r?\n(?:[ ]{2}.*\r?\n)+/m,
    'compatibility: >-\n'
    + '  Node.js 22+ and an AVA harness MCP entry carrying Genesys Cloud OAuth client credentials\n'
    + '  and AVA_HABITAT. The Genesys Cloud engine is bundled, so no sibling skill is needed to\n'
    + '  build a flow. The summary and wrap-up steps call the ava-custom-summary and\n'
    + '  ava-wrap-up-codes skills; the final step optionally calls ava-navigator.\n',
  );
  // Flat layout: scripts sit beside SKILL.md, not under a scripts folder.
  return text.replace(
    /^# AVA bot flow builder\r?$/m,
    '# AVA bot flow builder\n\n'
    + '> Arena distribution: every file sits in the skill root, so the commands below run the\n'
    + '> scripts from the skill folder directly and references are cited by file name.',
  );
}

/** The engine is vendored, so the cross-skill lookup that justified engineLib is gone. */
function buildGcJs() {
  const text = read(path.join(SRC, 'scripts', 'lib', 'gc.js'));
  const start = text.indexOf('function engineLib(');
  const end = text.indexOf('const UUID =');
  if (start < 0 || end < 0) throw new Error('gc.js no longer has the engineLib block this build rewrites.');

  const replacement = [
    '// The Genesys Cloud engine ships inside this package, so there is no cross-skill',
    '// lookup: credentials, region resolution and the HTTP client load from here.',
    "const { resolveMcpCredentials } = require('./gc-mcp-credentials');",
    "const { resolveTarget } = require('./gc-regions');",
    "const { GenesysClient, ApiError } = require('./gc-genesys-client');",
    '',
    '',
  ].join('\n');

  return (text.slice(0, start) + replacement + text.slice(end))
    .replace(/^[ \t]*engineLib,\r?\n/m, '')
    .replace(/ \* Credentials, region normalisation and the HTTP client are reused from the\n \* gc-wrapup-codes engine so both skills authenticate identically\./,
      ' * Credentials, region normalisation and the HTTP client are bundled with this\n'
      + ' * package so it authenticates without any other skill installed.');
}

function buildManifest(files) {
  return {
    name: 'ava-bot-flow-builder',
    version: '1.1.0',
    description: 'Builds, publishes and verifies the Genesys Cloud Architect bot flow that fronts a '
      + 'published Agentic Virtual Agent, including escalation routing, outcome and milestone tracking, '
      + 'After Contact summary and wrap-up codes, and speech and text analytics mapping.',
    author: 'Robert Wakefield-Carl',
    license: 'Internal redistribution; not an official Genesys release.',
    requires: {
      skills: ['ava-custom-summary', 'ava-wrap-up-codes'],
      tools: ['Node.js 22+', 'AVA harness MCP entry with Genesys Cloud OAuth client credentials'],
      optional: ['ava-navigator'],
    },
    install: {
      target: 'skills folder named ava-bot-flow-builder under your IDE base',
      scripts: { windows: 'install.ps1', unix: 'install.sh' },
    },
    files,
  };
}

const INSTALL_PS1 = `#!/usr/bin/env pwsh
param(
  [Parameter(Mandatory = $true)]
  [string]$DestinationRoot
)
$ErrorActionPreference = "Stop"
if (-not (Test-Path (Join-Path $PSScriptRoot "SKILL.md"))) {
  throw "Run install.ps1 from the extracted ava-bot-flow-builder folder."
}
Copy-Item -Recurse -Force $PSScriptRoot $DestinationRoot
Write-Host "Installed ava-bot-flow-builder to $DestinationRoot"
Write-Host "Verify with: node (Join-Path $DestinationRoot 'ava-bot-flow-builder.js') whoami"
`;

const INSTALL_SH = `#!/usr/bin/env bash
set -euo pipefail
if [ ! -f "SKILL.md" ]; then
  echo "error: run install.sh from inside the ava-bot-flow-builder folder." >&2
  exit 1
fi
if [ -z "\${DESTINATION_ROOT:-}" ]; then
  echo "error: set DESTINATION_ROOT to the install target folder." >&2
  exit 1
fi
rm -rf "$DESTINATION_ROOT"
cp -R "$(pwd)" "$DESTINATION_ROOT"
echo "Installed ava-bot-flow-builder to $DESTINATION_ROOT"
echo "Verify with: node \\"$DESTINATION_ROOT/ava-bot-flow-builder.js\\" whoami"
`;

function main() {
  if (!fs.existsSync(SRC)) throw new Error(`Source skill not found at ${SRC}`);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  write('SKILL.md', buildSkillMd());
  for (const doc of DOCS) {
    write(doc, flattenDocPaths(delinkSiblingSkills(read(path.join(SRC, 'references', doc)))));
  }
  for (const script of SCRIPTS) {
    const text = flattenDocPaths(read(path.join(SRC, 'scripts', script))).replace(/require\('\.\/lib\//g, "require('./");
    write(script, lintSafeRegexColons(text));
  }
  for (const lib of LIBS) {
    if (lib === 'gc.js') continue;
    write(lib, lintSafeRegexColons(flattenDocPaths(read(path.join(SRC, 'scripts', 'lib', lib)))));
  }
  write('gc.js', lintSafeRegexColons(buildGcJs()));
  for (const [from, to] of Object.entries(VENDORED)) {
    write(to, lintSafeRegexColons(read(path.join(ENGINE, from))));
  }
  write('install.ps1', INSTALL_PS1);
  write('install.sh', INSTALL_SH);

  const files = ['SKILL.md', ...DOCS, ...SCRIPTS, ...LIBS, ...Object.values(VENDORED), 'install.ps1', 'install.sh', 'MANIFEST.json'];
  write('MANIFEST.json', `${JSON.stringify(buildManifest(files), null, 2)}\n`);

  // A rewrite that silently fails to match ships a broken package, so every
  // trace of the nested layout is a build error rather than a reviewer's problem.
  const residue = [];
  for (const file of files) {
    const text = read(path.join(OUT, file));
    for (const [label, pattern] of [
      ['nested reference path', /references\//],
      ['nested script path', /scripts\//],
      ['cross-skill engine lookup', /engineLib/],
      ['parent-relative path', /\.\.[/\\]/],
    ]) {
      if (pattern.test(text)) residue.push(`${file}: ${label}`);
    }
  }
  if (residue.length) {
    throw new Error(`Flattening left the nested layout behind:\n  ${residue.join('\n  ')}`);
  }

  console.log(JSON.stringify({ ok: true, out: OUT, files: files.length }, null, 2));
}

main();
