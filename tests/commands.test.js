#!/usr/bin/env node
// Every ponytail command the pi extension registers must also ship as a
// file-based command for the hosts that need one: Claude Code (commands/*.toml,
// which Gemini CLI reuses) and OpenCode (.opencode/command/*.md). /ponytail-help
// was advertised in the README and the help card but missing both files; this
// guards that drift -- a registered command with no adapter file fails here.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

// pi-extension registers the canonical command set.
const piSource = fs.readFileSync(path.join(root, 'pi-extension', 'index.js'), 'utf8');
const commands = [...piSource.matchAll(/registerCommand\(["']([\w-]+)["']/g)].map((m) => m[1]);

test('pi registers at least the base command', () => {
  assert.ok(commands.includes('ponytail'), 'expected pi to register a ponytail command');
});

test('every registered command ships a Claude commands/*.toml', () => {
  for (const name of commands) {
    assert.ok(
      fs.existsSync(path.join(root, 'commands', `${name}.toml`)),
      `missing commands/${name}.toml`,
    );
  }
});

test('every registered command ships an OpenCode .opencode/command/*.md', () => {
  for (const name of commands) {
    assert.ok(
      fs.existsSync(path.join(root, '.opencode', 'command', `${name}.md`)),
      `missing .opencode/command/${name}.md`,
    );
  }
});

// --- The command set must agree across every host that declares it ---

// pi is the canonical registry. Hermes declares its set twice -- plugin.yaml
// provides_commands and the registrations in __init__.py -- and both used to be
// checked against hand-written lists in tests/hermes-plugin.test.js. Adding a
// command to pi plus its adapter files therefore left Hermes silently behind:
// the whole root suite stayed green while plugin.yaml never learned the command.

function yamlList(manifest, key) {
  const block = manifest.match(new RegExp(`^${key}:\\n((?: {2}- .*\\n)+)`, 'm'));
  if (!block) return [];
  return [...block[1].matchAll(/^ {2}- (.+)$/gm)].map((m) => m[1].trim());
}

const manifest = fs.readFileSync(path.join(root, 'plugin.yaml'), 'utf8');

test('Hermes plugin.yaml declares exactly the registered commands', () => {
  assert.deepEqual(
    yamlList(manifest, 'provides_commands').sort(),
    [...commands].sort(),
    'plugin.yaml provides_commands drifted from the pi registry',
  );
});

test('Hermes plugin.yaml declares exactly the shipped skills', () => {
  const skillDirs = fs.readdirSync(path.join(root, 'skills'))
    .filter((name) => fs.existsSync(path.join(root, 'skills', name, 'SKILL.md')))
    .sort();
  assert.deepEqual(
    yamlList(manifest, 'provides_skills').sort(),
    skillDirs,
    'plugin.yaml provides_skills drifted from skills/',
  );
});

test('Hermes __init__.py registers every command', () => {
  const py = fs.readFileSync(path.join(root, '__init__.py'), 'utf8');
  const missing = commands.filter((name) => !py.includes(`"${name}"`) && !py.includes(`'${name}'`));
  assert.deepEqual(missing, [], '__init__.py does not register: ' + missing.join(', '));
});

// --- the shipped OpenCode command files must actually parse ---

test('every OpenCode command file parses into a usable command', () => {
  // tests above only check that the file EXISTS. The plugin parses each one and
  // drops anything it cannot read, so a broken frontmatter edit would remove the
  // command silently while every existence check stayed green.
  const { parseCommandFile } = require('../.opencode/plugins/ponytail-frontmatter.cjs');
  const dir = path.join(root, '.opencode', 'command');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  assert.ok(files.length > 0, 'no command files found');

  for (const file of files) {
    const parsed = parseCommandFile(path.join(dir, file));
    assert.ok(parsed, `${file} did not parse (frontmatter missing or malformed)`);
    assert.ok(
      typeof parsed.description === 'string' && parsed.description.trim().length > 10,
      `${file} has no usable description`,
    );
    assert.ok(
      typeof parsed.template === 'string' && parsed.template.trim().length > 20,
      `${file} has no usable prompt body`,
    );
  }
});
