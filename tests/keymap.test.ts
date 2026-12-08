/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  afterKeyword,
  compileActiveRules,
  formatChord,
  formatRule,
  isSupportedKey,
  KEY_PRESETS,
  MAX_RULES,
  MOD_COMMAND,
  MOD_CONTROL,
  MOD_OPTION,
  MOD_SHIFT,
  parseEquation,
  parseStoredState,
  SUPPORTED_KEYS,
  type KeyMappingRule,
} from '../src/keymap.ts';

// Exact match of products/maka/desktop-shell/src/key_mapping.rs::is_supported_key
function rustIsSupportedKey(key: number): boolean {
  return (
    (key >= 0x00 && key <= 0x09) ||
    (key >= 0x0b && key <= 0x17) ||
    (key >= 0x19 && key <= 0x1a) ||
    (key >= 0x1c && key <= 0x1d) ||
    (key >= 0x1f && key <= 0x20) ||
    (key >= 0x22 && key <= 0x26) ||
    key === 0x28 ||
    (key >= 0x2d && key <= 0x2e) ||
    (key >= 0x30 && key <= 0x31) ||
    key === 0x33 ||
    key === 0x35 ||
    (key >= 0x7b && key <= 0x7e)
  );
}

test('SUPPORTED_KEYS matches #7673 Rust is_supported_key bit-for-bit across 0..255', () => {
  assert.equal(SUPPORTED_KEYS.length, 45);
  const codes = new Set(SUPPORTED_KEYS.map((k) => k.code));
  assert.equal(codes.size, 45);

  for (let code = 0; code < 256; code++) {
    assert.equal(
      isSupportedKey(code),
      rustIsSupportedKey(code),
      `mismatch at virtual key code 0x${code.toString(16)}`,
    );
  }

  // Explicitly assert CapsLock (0x39), modifier keys, punctuation, and F-keys are excluded
  for (const forbidden of [0x39, 0x37, 0x38, 0x3a, 0x3b, 0x18, 0x1b, 0x21, 0x29, 0x7a]) {
    assert.equal(isSupportedKey(forbidden), false);
  }
});

test('compileActiveRules enforces #7673 CompiledRuleSet invariants', () => {
  assert.equal(compileActiveRules([]).ok, false);

  const valid: KeyMappingRule = {
    fromKey: 0x26, // J
    fromModifiers: MOD_CONTROL,
    toKey: 0x7d, // Down
    toModifiers: 0,
  };
  assert.equal(compileActiveRules([valid]).ok, true);

  // Unsupported fromKey (CapsLock 0x39)
  const capsRes = compileActiveRules([{ fromKey: 0x39, fromModifiers: 0, toKey: 0x35, toModifiers: 0 }]);
  assert.equal(capsRes.ok, false);
  if (!capsRes.ok) assert.equal(capsRes.code, 'unsupportedFromKey');

  // Unsupported toKey (Control 0x3b)
  const ctrlRes = compileActiveRules([{ fromKey: 0x35, fromModifiers: 0, toKey: 0x3b, toModifiers: 0 }]);
  assert.equal(ctrlRes.ok, false);
  if (!ctrlRes.ok) assert.equal(ctrlRes.code, 'unsupportedToKey');

  // Modifier range 0..15
  const modRes = compileActiveRules([{ fromKey: 0x00, fromModifiers: 16, toKey: 0x01, toModifiers: 0 }]);
  assert.equal(modRes.ok, false);
  if (!modRes.ok) assert.equal(modRes.code, 'invalidFromModifiers');

  // Self-loop rejected
  const selfRes = compileActiveRules([{ fromKey: 0x00, fromModifiers: MOD_CONTROL, toKey: 0x00, toModifiers: MOD_CONTROL }]);
  assert.equal(selfRes.ok, false);
  if (!selfRes.ok) assert.equal(selfRes.code, 'selfLoop');

  // Duplicate source chord rejected
  const dupRes = compileActiveRules([
    { fromKey: 0x00, fromModifiers: MOD_OPTION, toKey: 0x08, toModifiers: MOD_COMMAND },
    { fromKey: 0x00, fromModifiers: MOD_OPTION, toKey: 0x09, toModifiers: MOD_COMMAND },
  ]);
  assert.equal(dupRes.ok, false);
  if (!dupRes.ok) assert.equal(dupRes.code, 'duplicateChord');

  // Exactly MAX_RULES (64) succeeds; 65 fails
  const maxRules: KeyMappingRule[] = [];
  for (const key of [0x00, 0x08, 0x09, 0x35]) {
    for (let mods = 0; mods < 16; mods++) {
      maxRules.push({ fromKey: key, fromModifiers: mods, toKey: 0x00, toModifiers: (mods + 1) % 16 });
    }
  }
  assert.equal(maxRules.length, MAX_RULES);
  assert.equal(compileActiveRules(maxRules).ok, true);
  assert.equal(
    compileActiveRules([
      ...maxRules,
      { fromKey: 0x01, fromModifiers: 0, toKey: 0x00, toModifiers: 0 },
    ]).ok,
    false,
  );
});

test('all built-in presets compile cleanly under #7673 rules', () => {
  assert.ok(KEY_PRESETS.length >= 4);
  for (const preset of KEY_PRESETS) {
    const res = compileActiveRules(preset.rules);
    assert.equal(res.ok, true, `preset ${preset.id} failed to compile`);
  }
});

test('parseEquation & formatRule handle aliases and reject unsupported keys', () => {
  const ok = parseEquation('ctrl + j = down');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.rule, {
      fromKey: 0x26,
      fromModifiers: MOD_CONTROL,
      toKey: 0x7d,
      toModifiers: 0,
    });
    assert.equal(formatRule(ok.rule), 'Ctrl+J → Down');
    assert.equal(formatRule(ok.rule, 'symbols'), '⌃J → ↓');
  }

  const arrow = parseEquation('opt+shift+cmd+c -> esc');
  assert.equal(arrow.ok, true);
  if (arrow.ok) {
    assert.equal(arrow.rule.fromModifiers, MOD_OPTION | MOD_SHIFT | MOD_COMMAND);
    assert.equal(arrow.rule.toKey, 0x35);
    assert.equal(formatChord(arrow.rule.fromKey, arrow.rule.fromModifiers), 'Option+Shift+Cmd+C');
  }

  const caps = parseEquation('capslock = escape');
  assert.equal(caps.ok, false);
  if (!caps.ok) assert.equal(caps.reason, 'unsupportedKey');

  const self = parseEquation('ctrl+a = ctrl+a');
  assert.equal(self.ok, false);
  if (!self.ok) assert.equal(self.reason, 'selfLoop');

  assert.equal(afterKeyword('remap ctrl+j = down', ['remap', '改键']), 'ctrl+j = down');
  assert.equal(afterKeyword('改键: ctrl+g = esc', ['remap', '改键']), 'ctrl+g = esc');
});

test('parseStoredState supports v2 and gracefully migrates legacy v1 rules', () => {
  const legacy = JSON.stringify({
    version: 1,
    rules: [
      { id: 'r1', equation: 'ctrl + j = down', enabled: true },
      { id: 'r2', equation: 'capslock = escape', enabled: true }, // unsupported in #7673 -> skipped
    ],
  });
  const migrated = parseStoredState(legacy);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.rules.length, 1);
  assert.equal(migrated.rules[0]!.id, 'r1');
  assert.equal(migrated.rules[0]!.fromKey, 0x26);
  assert.equal(migrated.rules[0]!.toKey, 0x7d);

  assert.deepEqual(parseStoredState('not-json'), { version: 2, rules: [] });
});
