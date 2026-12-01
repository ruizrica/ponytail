#!/usr/bin/env node
// Shared Ponytail instruction builder for Claude hooks and Pi extension.

const fs = require('fs');
const path = require('path');
const { DEFAULT_MODE, normalizeMode, normalizePersistedMode } = require('./ponytail-config');

const INDEPENDENT_MODES = new Set(['review']);
const SKILL_PATH = path.join(__dirname, '..', 'skills', 'ponytail', 'SKILL.md');
const AGENTS_PATH = path.join(__dirname, '..', 'AGENTS.md');

function filterSkillBodyForMode(body, mode) {
  const effectiveMode = normalizeMode(mode) || DEFAULT_MODE;
  const withoutFrontmatter = String(body || '').replace(/^---[\s\S]*?---\s*/, '');

  // Only the intensity table rows and worked examples are mode-specific, and
  // both are keyed by a mode name (lite/full/ultra). A bullet whose label is
  // not a mode — e.g. "No unrequested abstractions: ..." — is a normal rule
  // and must be kept verbatim.
  return withoutFrontmatter
    .split(/\r?\n/)
    .filter((line) => {
      const tableLabel = line.match(/^\|\s*\*\*(.+?)\*\*\s*\|/);
      if (tableLabel) {
        const labelMode = normalizeMode(tableLabel[1].trim());
        if (labelMode) return labelMode === effectiveMode;
      }

      // Require a quoted value: every worked example is `- lite: "..."`. Without
      // this, an ordinary rule bullet that happens to start with a mode word
      // (e.g. "- Full: ...") is silently dropped in every other mode — it looks
      // like a worked example but is really prose meant to survive verbatim.
      const exampleLabel = line.match(/^-\s*([^:]+):\s*"/);
      if (exampleLabel) {
        const labelMode = normalizeMode(exampleLabel[1].trim());
        if (labelMode) return labelMode === effectiveMode;
      }

      return true;
    })
    .join('\n');
}

// Used only when SKILL.md cannot be read. It serves AGENTS.md: the repo's
// canonical compact ruleset, shipped in the package, byte-guarded against every
// host copy by scripts/check-rule-copies.js, and already what seven hosts emit
// natively (Cursor, Windsurf, Cline, Agents, Qoder, Copilot, Kiro).
//
// This used to be a third hand-maintained copy of the rules, unguarded, and it
// had drifted: it still promised "at most three short lines" after the skill
// dropped that cap. Deriving it removes the copy instead of adding a check.
// ponytail: strip only the repo-self note AGENTS.md appends; the rest is verbatim.
function getFallbackInstructions(mode) {
  const header = 'PONYTAIL MODE ACTIVE — level: ' + mode + '\n\n' +
    'ACTIVE EVERY RESPONSE. Off only: "stop ponytail" / "normal mode". ' +
    'Switch level: `/ponytail lite|full|ultra`.\n\n';

  try {
    return header + fs.readFileSync(AGENTS_PATH, 'utf8')
      .replace(/^---[\s\S]*?---\s*/, '')
      .replace(/\n\n\(Yes, this file also applies[\s\S]*?\)\s*$/, '')
      .trim();
  } catch (e) {
    return header + 'Ruleset unavailable: neither skills/ponytail/SKILL.md nor AGENTS.md could be read. Reinstall the plugin.';
  }
}

function getPonytailInstructions(mode) {
  const configuredMode = normalizePersistedMode(mode) || DEFAULT_MODE;

  if (INDEPENDENT_MODES.has(configuredMode)) {
    return 'PONYTAIL MODE ACTIVE — level: ' + configuredMode + '. Behavior defined by /ponytail-' + configuredMode + ' skill.';
  }

  const effectiveMode = normalizeMode(configuredMode) || DEFAULT_MODE;

  try {
    return 'PONYTAIL MODE ACTIVE — level: ' + effectiveMode + '\n\n' +
      filterSkillBodyForMode(fs.readFileSync(SKILL_PATH, 'utf8'), effectiveMode);
  } catch (e) {
    return getFallbackInstructions(effectiveMode);
  }
}

module.exports = {
  filterSkillBodyForMode,
  getFallbackInstructions,
  getPonytailInstructions,
};
