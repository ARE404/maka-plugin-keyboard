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
  buildLeaseRequest,
  checkRulePlatformCompatibility,
  COMMON_APP_BUNDLES,
  compileActiveRules,
  computeScopeDigest,
  DEFAULT_ALONE_TIMEOUT_MS,
  formatChord,
  formatRule,
  formatRuleEquation,
  getKeyLabel,
  getModifierOptions,
  getPlatformCapabilities,
  getPresetsForPlatform,
  isCapsLockKey,
  isModifierKey,
  isRegularKey,
  isSupportedKey,
  isValidBundleId,
  KEY_CAPS_LOCK,
  KEY_DELETE,
  KEY_ESCAPE,
  KEY_FORWARD_DELETE,
  KEY_L,
  KEY_LEFT_COMMAND,
  KEY_LEFT_CONTROL,
  KEY_LEFT_OPTION,
  KEY_PRESETS,
  KEY_RETURN,
  KEY_RIGHT_COMMAND,
  KEY_RIGHT_CONTROL,
  KEY_RIGHT_OPTION,
  MAX_APP_CONDITIONS_PER_RULE,
  MAX_RULES,
  MOD_COMMAND,
  WINDOWS_KEY_PRESETS,
  MOD_CONTROL,
  MOD_HYPER,
  MOD_OPTION,
  MOD_SHIFT,
  parseEquation,
  parseStoredState,
  SUPPORTED_KEYS,
  type KeyMappingRule,
  type RuleSpec,
} from '../src/keymap.ts';

// Exact match of products/maka/desktop-shell/src/key_mapping.rs::is_supported_key (#7724)
function rustIsSupportedKeyV2(key: number): boolean {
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
    (key >= 0x36 && key <= 0x3e) ||
    (key >= 0x60 && key <= 0x65) ||
    key === 0x67 ||
    key === 0x6d ||
    key === 0x6f ||
    (key >= 0x73 && key <= 0x7e)
  );
}

test('SUPPORTED_KEYS matches #7724 Rust is_supported_key bit-for-bit across 0..255', () => {
  assert.equal(SUPPORTED_KEYS.length, 71);
  const codes = new Set(SUPPORTED_KEYS.map((k) => k.code));
  assert.equal(codes.size, 71);

  for (let code = 0; code < 256; code++) {
    assert.equal(
      isSupportedKey(code),
      rustIsSupportedKeyV2(code),
      'mismatch at virtual key code 0x' + code.toString(16),
    );
  }

  // Verify key classification helpers
  assert.equal(isCapsLockKey(KEY_CAPS_LOCK), true);
  assert.equal(isModifierKey(KEY_CAPS_LOCK), false);
  assert.equal(isRegularKey(KEY_CAPS_LOCK), false);
  assert.equal(isModifierKey(KEY_LEFT_CONTROL), true);
  assert.equal(isModifierKey(KEY_RIGHT_CONTROL), true);
  assert.equal(isModifierKey(KEY_RIGHT_COMMAND), true);
  assert.equal(isRegularKey(KEY_ESCAPE), true);
  assert.equal(isRegularKey(0x7a), true); // F1
  assert.equal(isRegularKey(0x73), true); // Home
  // Reserved F20 (0x5a) and media/punctuation keys remain excluded
  for (const forbidden of [0x5a, 0x48, 0x18, 0x1b, 0x21, 0x29]) {
    assert.equal(isSupportedKey(forbidden), false);
  }
});

test('compileActiveRules compiles CapsLock tap-hold (Left Ctrl & Hyper) and side-specific modifiers', () => {
  const capsCtrl: RuleSpec = {
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeldKeys: [KEY_LEFT_CONTROL],
    aloneTimeoutMs: DEFAULT_ALONE_TIMEOUT_MS,
  };
  const res1 = compileActiveRules([capsCtrl]);
  assert.equal(res1.ok, true);
  if (res1.ok) {
    assert.equal(res1.totalCount, 1);
    assert.equal(res1.rules.length, 0);
    assert.equal(res1.modifierRemaps.length, 0);
    assert.deepEqual(res1.tapHoldRules, [
      {
        fromKey: 57,
        toIfAlone: { key: 53 },
        toWhileHeldKeys: [59],
        aloneTimeoutMs: 250,
      },
    ]);
    // Ensure zero extra fields that would fail Rust deny_unknown_fields
    assert.equal('kind' in res1.tapHoldRules[0]!, false);
    assert.equal('frontmostApplicationIf' in res1.tapHoldRules[0]!, false);
  }

  const capsHyper: RuleSpec = {
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeld: MOD_HYPER,
    aloneTimeoutMs: 300,
  };
  const res2 = compileActiveRules([capsHyper]);
  assert.equal(res2.ok, true);
  if (res2.ok) {
    assert.deepEqual(res2.tapHoldRules, [
      {
        fromKey: 57,
        toIfAlone: { key: 53 },
        toWhileHeld: 15,
        aloneTimeoutMs: 300,
      },
    ]);
  }

  // Side-specific right modifiers + standalone modifier remap
  const sideCombo: RuleSpec[] = [
    {
      kind: 'tapHold',
      fromKey: 0x31, // Space
      toIfAlone: { key: 0x31 },
      toWhileHeldKeys: [KEY_RIGHT_CONTROL, KEY_RIGHT_OPTION],
      aloneTimeoutMs: 200,
    },
    {
      kind: 'modifier',
      fromKey: KEY_RIGHT_COMMAND,
      toKey: KEY_RIGHT_OPTION,
    },
  ];
  const res3 = compileActiveRules(sideCombo);
  assert.equal(res3.ok, true);
  if (res3.ok) {
    assert.equal(res3.totalCount, 2);
    assert.deepEqual(res3.tapHoldRules[0]!.toWhileHeldKeys, [61, 62]);
    assert.deepEqual(res3.modifierRemaps, [{ fromKey: 54, toKey: 61 }]);
  }
});

test('compileActiveRules enforces #7724 invariants across chord, modifier, tapHold, and cross-table conflicts', () => {
  assert.equal(compileActiveRules([]).ok, false);

  // Modifier keys and CapsLock rejected in chord rules
  const capsInChord = compileActiveRules([
    { kind: 'chord', fromKey: KEY_CAPS_LOCK, fromModifiers: 0, toKey: KEY_ESCAPE, toModifiers: 0 },
  ]);
  assert.equal(capsInChord.ok, false);
  if (!capsInChord.ok) assert.equal(capsInChord.code, 'modifierKeyInChord');

  const ctrlToChord = compileActiveRules([
    { kind: 'chord', fromKey: KEY_ESCAPE, fromModifiers: 0, toKey: KEY_LEFT_CONTROL, toModifiers: 0 },
  ]);
  assert.equal(ctrlToChord.ok, false);
  if (!ctrlToChord.ok) assert.equal(ctrlToChord.code, 'modifierKeyInChord');

  // Standalone modifier validation
  const regInMod = compileActiveRules([{ kind: 'modifier', fromKey: 0x00, toKey: KEY_ESCAPE }]);
  assert.equal(regInMod.ok, false);
  if (!regInMod.ok) assert.equal(regInMod.code, 'invalidModifierFromKey');

  const capsTarget = compileActiveRules([
    { kind: 'modifier', fromKey: KEY_LEFT_CONTROL, toKey: KEY_CAPS_LOCK },
  ]);
  assert.equal(capsTarget.ok, false);
  if (!capsTarget.ok) assert.equal(capsTarget.code, 'capsLockAsTarget');

  const modSelfLoop = compileActiveRules([
    { kind: 'modifier', fromKey: KEY_RIGHT_OPTION, toKey: KEY_RIGHT_OPTION },
  ]);
  assert.equal(modSelfLoop.ok, false);
  if (!modSelfLoop.ok) assert.equal(modSelfLoop.code, 'selfLoop');

  // Tap-Hold validation: mutual exclusion, duplicate held keys, timeout range, self-loop without toIfAlone
  const bothHeld = compileActiveRules([
    {
      kind: 'tapHold',
      fromKey: KEY_CAPS_LOCK,
      toIfAlone: { key: KEY_ESCAPE },
      toWhileHeld: MOD_CONTROL,
      toWhileHeldKeys: [KEY_LEFT_CONTROL],
    },
  ]);
  assert.equal(bothHeld.ok, false);
  if (!bothHeld.ok) assert.equal(bothHeld.code, 'invalidHeldModifiers');

  const dupHeldKey = compileActiveRules([
    {
      kind: 'tapHold',
      fromKey: KEY_CAPS_LOCK,
      toIfAlone: { key: KEY_ESCAPE },
      toWhileHeldKeys: [KEY_LEFT_CONTROL, KEY_LEFT_CONTROL],
    },
  ]);
  assert.equal(dupHeldKey.ok, false);
  if (!dupHeldKey.ok) assert.equal(dupHeldKey.code, 'duplicateHeldKey');

  const badTimeoutLow = compileActiveRules([
    {
      kind: 'tapHold',
      fromKey: KEY_CAPS_LOCK,
      toIfAlone: { key: KEY_ESCAPE },
      toWhileHeldKeys: [KEY_LEFT_CONTROL],
      aloneTimeoutMs: 49,
    },
  ]);
  assert.equal(badTimeoutLow.ok, false);
  if (!badTimeoutLow.ok) assert.equal(badTimeoutLow.code, 'invalidAloneTimeout');

  const badTimeoutHigh = compileActiveRules([
    {
      kind: 'tapHold',
      fromKey: KEY_CAPS_LOCK,
      toIfAlone: { key: KEY_ESCAPE },
      toWhileHeldKeys: [KEY_LEFT_CONTROL],
      aloneTimeoutMs: 2001,
    },
  ]);
  assert.equal(badTimeoutHigh.ok, false);
  if (!badTimeoutHigh.ok) assert.equal(badTimeoutHigh.code, 'invalidAloneTimeout');

  const badAloneKey = compileActiveRules([
    {
      kind: 'tapHold',
      fromKey: KEY_CAPS_LOCK,
      toIfAlone: { key: KEY_LEFT_CONTROL },
      toWhileHeldKeys: [KEY_LEFT_OPTION],
    },
  ]);
  assert.equal(badAloneKey.ok, false);
  if (!badAloneKey.ok) assert.equal(badAloneKey.code, 'invalidAloneKey');

  // Self-loop tap-hold without toIfAlone (Left Control held -> Left Control only)
  const selfTapHold = compileActiveRules([
    {
      kind: 'tapHold',
      fromKey: KEY_LEFT_CONTROL,
      toWhileHeldKeys: [KEY_LEFT_CONTROL],
    },
  ]);
  assert.equal(selfTapHold.ok, false);
  if (!selfTapHold.ok) assert.equal(selfTapHold.code, 'selfLoop');

  // Cross-table conflict: CapsLock modifierRemap + CapsLock tapHold with same condition
  const crossModConflict = compileActiveRules([
    { kind: 'modifier', fromKey: KEY_CAPS_LOCK, toKey: KEY_LEFT_CONTROL },
    { kind: 'tapHold', fromKey: KEY_CAPS_LOCK, toIfAlone: { key: KEY_ESCAPE }, toWhileHeld: MOD_HYPER },
  ]);
  assert.equal(crossModConflict.ok, false);
  if (!crossModConflict.ok) assert.equal(crossModConflict.code, 'conflictingRule');

  // Cross-table conflict: regular key chord + tapHold with same condition
  const crossChordConflict = compileActiveRules([
    { kind: 'chord', fromKey: 0x31, fromModifiers: MOD_CONTROL, toKey: KEY_ESCAPE, toModifiers: 0 },
    { kind: 'tapHold', fromKey: 0x31, toIfAlone: { key: 0x31 }, toWhileHeld: MOD_SHIFT },
  ]);
  assert.equal(crossChordConflict.ok, false);
  if (!crossChordConflict.ok) assert.equal(crossChordConflict.code, 'conflictingRule');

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

test('app-scoped conditions normalize, allow distinct scopes on same key, and reject invalid bundle IDs', () => {
  // All built-in common app bundles must be valid
  for (const app of COMMON_APP_BUNDLES) {
    assert.equal(isValidBundleId(app.bundleId), true, 'invalid built-in bundle: ' + app.bundleId);
  }

  // Same source key with different app conditions compiles cleanly
  const scopedRes = compileActiveRules([
    {
      kind: 'tapHold',
      fromKey: KEY_CAPS_LOCK,
      toIfAlone: { key: KEY_ESCAPE },
      toWhileHeldKeys: [KEY_LEFT_CONTROL],
      frontmostApplicationIf: [' com.apple.Terminal ', 'com.googlecode.iterm2', 'COM.APPLE.TERMINAL'],
    },
    {
      kind: 'tapHold',
      fromKey: KEY_CAPS_LOCK,
      toIfAlone: { key: KEY_ESCAPE },
      toWhileHeld: MOD_HYPER,
      frontmostApplicationUnless: ['com.apple.Terminal', 'com.googlecode.iterm2'],
    },
  ]);
  assert.equal(scopedRes.ok, true);
  if (scopedRes.ok) {
    assert.deepEqual(scopedRes.tapHoldRules[0]!.frontmostApplicationIf, [
      'com.apple.terminal',
      'com.googlecode.iterm2',
    ]);
    assert.equal('frontmostApplicationUnless' in scopedRes.tapHoldRules[0]!, false);
    assert.deepEqual(scopedRes.tapHoldRules[1]!.frontmostApplicationUnless, [
      'com.apple.terminal',
      'com.googlecode.iterm2',
    ]);
  }

  // Same normalized condition on same key is rejected as duplicate
  const dupScoped = compileActiveRules([
    {
      kind: 'modifier',
      fromKey: KEY_CAPS_LOCK,
      toKey: KEY_LEFT_CONTROL,
      frontmostApplicationIf: ['com.apple.Terminal'],
    },
    {
      kind: 'modifier',
      fromKey: KEY_CAPS_LOCK,
      toKey: KEY_ESCAPE,
      frontmostApplicationIf: ['COM.APPLE.TERMINAL'],
    },
  ]);
  assert.equal(dupScoped.ok, false);
  if (!dupScoped.ok) assert.equal(dupScoped.code, 'duplicateRule');

  // Invalid bundle IDs rejected: empty, whitespace, control chars, >255 bytes, >32 entries
  for (const bad of ['', '   ', 'com.apple Terminal', 'com.app\tfoo', 'com.app\nfoo', 'a'.repeat(256)]) {
    assert.equal(isValidBundleId(bad), false, 'expected invalid: ' + JSON.stringify(bad));
    const res = compileActiveRules([
      {
        kind: 'modifier',
        fromKey: KEY_CAPS_LOCK,
        toKey: KEY_LEFT_CONTROL,
        frontmostApplicationIf: [bad],
      },
    ]);
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'invalidBundleId');
  }

  const tooManyApps = Array.from({ length: MAX_APP_CONDITIONS_PER_RULE + 1 }, (_, i) => 'com.example.app' + i);
  const tooManyRes = compileActiveRules([
    {
      kind: 'modifier',
      fromKey: KEY_CAPS_LOCK,
      toKey: KEY_LEFT_CONTROL,
      frontmostApplicationUnless: tooManyApps,
    },
  ]);
  assert.equal(tooManyRes.ok, false);
  if (!tooManyRes.ok) assert.equal(tooManyRes.code, 'tooManyAppConditions');
});

test('all built-in presets compile cleanly under #7724 rules', () => {
  assert.ok(KEY_PRESETS.length >= 9);
  for (const preset of KEY_PRESETS) {
    const res = compileActiveRules(preset.rules);
    assert.equal(res.ok, true, 'Preset ' + preset.id + ' failed to compile');
  }
});

test('parseEquation & formatRule handle chords, F-keys, standalone modifiers, and reject invalid inputs', () => {
  const parsed = parseEquation('Ctrl+J = Down');
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.rule.kind, 'chord');
    assert.deepEqual(parsed.rule, {
      kind: 'chord',
      fromKey: 0x26,
      fromModifiers: MOD_CONTROL,
      toKey: 0x7d,
      toModifiers: 0,
    });
    assert.equal(formatRule(parsed.rule), 'Ctrl+J → Down');
    assert.equal(formatChord(0x26, MOD_CONTROL | MOD_SHIFT, 'symbols'), '⌃⇧J');
  }

  // Function and navigation keys now supported
  const fnParsed = parseEquation('cmd+f1 -> home');
  assert.equal(fnParsed.ok, true);
  if (fnParsed.ok) {
    assert.equal(fnParsed.rule.kind, 'chord');
    if (fnParsed.rule.kind === 'chord') {
      assert.equal(fnParsed.rule.fromKey, 0x7a);
      assert.equal(fnParsed.rule.toKey, 0x73);
    }
  }

  // Standalone modifier equation
  const capsParsed = parseEquation('capslock = lctrl');
  assert.equal(capsParsed.ok, true);
  if (capsParsed.ok) {
    assert.deepEqual(capsParsed.rule, {
      kind: 'modifier',
      fromKey: KEY_CAPS_LOCK,
      toKey: KEY_LEFT_CONTROL,
    });
    assert.equal(formatRule(capsParsed.rule), 'Caps Lock → Left Ctrl');
  }

  // CapsLock as target rejected
  const badCapsTarget = parseEquation('lctrl = capslock');
  assert.equal(badCapsTarget.ok, false);

  // Unsupported F20 / fn rejected
  const badFn = parseEquation('fn = esc');
  assert.equal(badFn.ok, false);
  if (!badFn.ok) assert.equal(badFn.reason, 'unsupportedKey');

  // P1-6: Multi-word key names must not mis-split ("Left Ctrl" must NOT become Ctrl+Left)
  const leftToRightCtrl = parseEquation('Left Ctrl = Right Ctrl');
  assert.equal(leftToRightCtrl.ok, true);
  if (leftToRightCtrl.ok) {
    assert.deepEqual(leftToRightCtrl.rule, {
      kind: 'modifier',
      fromKey: KEY_LEFT_CONTROL,
      toKey: KEY_RIGHT_CONTROL,
    });
  }

  const pageUpEq = parseEquation('Ctrl+J = Page Up');
  assert.equal(pageUpEq.ok, true);
  if (pageUpEq.ok && pageUpEq.rule.kind === 'chord') {
    assert.equal(pageUpEq.rule.fromKey, 0x26);
    assert.equal(pageUpEq.rule.fromModifiers, MOD_CONTROL);
    assert.equal(pageUpEq.rule.toKey, 0x74);
  }

  const fwdDelEq = parseEquation('Cmd+Fwd Del -> Page Down');
  assert.equal(fwdDelEq.ok, true);
  if (fwdDelEq.ok && fwdDelEq.rule.kind === 'chord') {
    assert.equal(fwdDelEq.rule.fromKey, 0x75);
    assert.equal(fwdDelEq.rule.fromModifiers, MOD_COMMAND);
    assert.equal(fwdDelEq.rule.toKey, 0x79);
  }

  // formatRuleEquation strips app conditions and round-trips cleanly through parseEquation
  const scopedChord: RuleSpec = {
    kind: 'chord',
    fromKey: 0x26,
    fromModifiers: MOD_CONTROL,
    toKey: 0x74, // Page Up
    toModifiers: 0,
    frontmostApplicationIf: ['com.apple.Terminal'],
  };
  const eq1 = formatRuleEquation(scopedChord);
  assert.equal(eq1, 'Ctrl+J = Page Up');
  const reparsed1 = parseEquation(eq1);
  assert.equal(reparsed1.ok, true);
  if (reparsed1.ok && reparsed1.rule.kind === 'chord') {
    assert.equal(reparsed1.rule.toKey, 0x74);
  }

  const scopedMod: RuleSpec = {
    kind: 'modifier',
    fromKey: KEY_CAPS_LOCK,
    toKey: KEY_LEFT_CONTROL,
    frontmostApplicationUnless: ['com.apple.dt.Xcode'],
  };
  const eq2 = formatRuleEquation(scopedMod);
  assert.equal(eq2, 'Caps Lock = Left Ctrl');
  const reparsed2 = parseEquation(eq2);
  assert.equal(reparsed2.ok, true);
  if (reparsed2.ok && reparsed2.rule.kind === 'modifier') {
    assert.equal(reparsed2.rule.fromKey, KEY_CAPS_LOCK);
    assert.equal(reparsed2.rule.toKey, KEY_LEFT_CONTROL);
  }

  // P1-5: Localized formatRule eliminates hardcoded English Tap/Hold/Only in/Except
  const localizedTapHold = formatRule(
    {
      kind: 'tapHold',
      fromKey: KEY_CAPS_LOCK,
      toIfAlone: { key: KEY_ESCAPE },
      toWhileHeld: MOD_HYPER,
      frontmostApplicationIf: ['com.apple.Terminal'],
    },
    'text',
    {
      tap: '轻按',
      hold: '长按',
      hyper: '超级键',
      onlyIn: (apps) => '仅限 ' + apps,
      exceptIn: (apps) => '排除 ' + apps,
    },
  );
  assert.equal(localizedTapHold, 'Caps Lock → 轻按 Escape / 长按 超级键 [仅限 Terminal]');

  assert.equal(afterKeyword('remap ctrl+j = down', ['remap', '改键']), 'ctrl+j = down');
  assert.equal(afterKeyword('改键：capslock = lctrl', ['remap', '改键']), 'capslock = lctrl');
});

test('parseStoredState supports v3, 100% lossless v0.3.0 (v2) migration, and legacy v1 migration', () => {
  // 1. v0.3.0 (version: 2) lossless migration
  const v2Raw = JSON.stringify({
    version: 2,
    rules: [
      { id: 'r1', fromKey: 0x26, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0, enabled: true },
      { id: 'r2', fromKey: 0x05, fromModifiers: MOD_CONTROL, toKey: 0x35, toModifiers: 0, enabled: false },
    ],
  });
  const migratedV2 = parseStoredState(v2Raw);
  assert.equal(migratedV2.version, 3);
  assert.equal(migratedV2.rules.length, 2);
  assert.deepEqual(migratedV2.rules[0], {
    id: 'r1',
    kind: 'chord',
    fromKey: 0x26,
    fromModifiers: MOD_CONTROL,
    toKey: 0x7d,
    toModifiers: 0,
    enabled: true,
  });
  assert.deepEqual(migratedV2.rules[1], {
    id: 'r2',
    kind: 'chord',
    fromKey: 0x05,
    fromModifiers: MOD_CONTROL,
    toKey: 0x35,
    toModifiers: 0,
    enabled: false,
  });

  // 2. v0.4.0 (version: 3) round-trip with tapHold, modifier, chord & app conditions
  const v3Raw = JSON.stringify({
    version: 3,
    rules: [
      {
        id: 'th1',
        kind: 'tapHold',
        fromKey: KEY_CAPS_LOCK,
        toIfAlone: { key: KEY_ESCAPE },
        toWhileHeldKeys: [KEY_LEFT_CONTROL],
        aloneTimeoutMs: 220,
        frontmostApplicationUnless: ['com.apple.dt.Xcode'],
        enabled: true,
      },
      {
        id: 'mod1',
        kind: 'modifier',
        fromKey: KEY_RIGHT_COMMAND,
        toKey: KEY_RIGHT_OPTION,
        frontmostApplicationIf: ['com.apple.Terminal'],
        enabled: true,
      },
      // Conflicting CapsLock modifier with same condition gets auto-disabled rather than dropped
      {
        id: 'mod-conflict',
        kind: 'modifier',
        fromKey: KEY_CAPS_LOCK,
        toKey: KEY_LEFT_CONTROL,
        frontmostApplicationUnless: ['com.apple.dt.Xcode'],
        enabled: true,
      },
    ],
  });
  const parsedV3 = parseStoredState(v3Raw);
  assert.equal(parsedV3.version, 3);
  assert.equal(parsedV3.rules.length, 3);
  assert.equal(parsedV3.rules[0]!.kind, 'tapHold');
  assert.deepEqual(parsedV3.rules[0]!.frontmostApplicationUnless, ['com.apple.dt.xcode']);
  assert.equal(parsedV3.rules[1]!.kind, 'modifier');
  assert.equal(parsedV3.rules[2]!.enabled, false);

  // 3. Legacy v1 migration still works
  const v1Raw = JSON.stringify({
    version: 1,
    rules: [
      { id: 'old-1', equation: 'ctrl+g = esc', enabled: true },
      { id: 'old-bad', equation: 'fn = esc', enabled: true },
    ],
  });
  const migratedV1 = parseStoredState(v1Raw);
  assert.equal(migratedV1.rules.length, 1);
  assert.equal(migratedV1.rules[0]!.id, 'old-1');
  assert.equal(migratedV1.rules[0]!.kind, 'chord');
  assert.equal(migratedV1.rules[0]!.fromKey, 0x05);
  assert.equal(migratedV1.rules[0]!.toKey, KEY_ESCAPE);
});

test('platform capability matrix distinguishes macOS, Windows, and unsupported platforms', () => {
  const mac = getPlatformCapabilities('macos');
  assert.equal(mac.platform, 'macos');
  assert.equal(mac.supportsKeyMapping, true);
  assert.equal(mac.supportsTapHold, true);
  assert.equal(mac.supportsAppConditions, true);
  assert.equal(mac.hasReservedSystemChords, false);
  assert.equal(mac.requiresOsPermissions, true);

  const win = getPlatformCapabilities('windows');
  assert.equal(win.platform, 'windows');
  assert.equal(win.supportsKeyMapping, true);
  assert.equal(win.supportsTapHold, false);
  assert.equal(win.supportsAppConditions, false);
  assert.equal(win.hasReservedSystemChords, true);
  assert.equal(win.requiresOsPermissions, false);

  const linux = getPlatformCapabilities('linux');
  assert.equal(linux.platform, 'unsupported');
  assert.equal(linux.supportsKeyMapping, false);
  assert.equal(linux.supportsTapHold, false);
  assert.equal(linux.supportsAppConditions, false);
});

test('Windows keycaps map Command to Win (never Ctrl) and distinguish Delete vs Backspace', () => {
  assert.deepEqual(
    getModifierOptions('windows').map((m) => m.name),
    ['Ctrl', 'Alt', 'Shift', 'Win'],
  );
  assert.deepEqual(
    getModifierOptions('macos').map((m) => m.name),
    ['Ctrl', 'Option', 'Shift', 'Cmd'],
  );

  assert.equal(getKeyLabel(KEY_LEFT_COMMAND, 'windows'), 'Left Win');
  assert.equal(getKeyLabel(KEY_RIGHT_COMMAND, 'windows'), 'Right Win');
  assert.equal(getKeyLabel(KEY_LEFT_OPTION, 'windows'), 'Left Alt');
  assert.equal(getKeyLabel(KEY_RIGHT_OPTION, 'windows'), 'Right Alt');
  assert.equal(getKeyLabel(KEY_DELETE, 'windows'), 'Backspace');
  assert.equal(getKeyLabel(KEY_FORWARD_DELETE, 'windows'), 'Delete');
  assert.equal(getKeyLabel(KEY_RETURN, 'windows'), 'Enter');

  assert.equal(getKeyLabel(KEY_LEFT_COMMAND, 'macos'), 'Left Cmd');
  assert.equal(getKeyLabel(KEY_DELETE, 'macos'), 'Delete');
  assert.equal(getKeyLabel(KEY_FORWARD_DELETE, 'macos'), 'Fwd Del');
  assert.equal(getKeyLabel(KEY_RETURN, 'macos'), 'Return');

  assert.equal(
    formatChord(0x0e, MOD_COMMAND | MOD_OPTION, 'text', 'windows'),
    'Alt+Win+E',
  );
  assert.equal(
    formatRule(
      { kind: 'modifier', fromKey: KEY_RIGHT_COMMAND, toKey: KEY_RIGHT_OPTION },
      'text',
      { platform: 'windows' },
    ),
    'Right Win → Right Alt',
  );

  const winDel = parseEquation('Ctrl+Alt+Delete = F1', 'windows');
  assert.equal(winDel.ok, true);
  if (winDel.ok && winDel.rule.kind === 'chord') {
    assert.equal(winDel.rule.fromKey, KEY_FORWARD_DELETE);
    assert.equal(winDel.rule.fromModifiers, MOD_CONTROL | MOD_OPTION);
  }

  const winBack = parseEquation('Ctrl+H = Backspace', 'windows');
  assert.equal(winBack.ok, true);
  if (winBack.ok && winBack.rule.kind === 'chord') {
    assert.equal(winBack.rule.toKey, KEY_DELETE);
    assert.equal(formatRuleEquation(winBack.rule, 'windows'), 'Ctrl+H = Backspace');
  }

  const winMod = parseEquation('Left Win = Left Alt', 'windows');
  assert.equal(winMod.ok, true);
  if (winMod.ok && winMod.rule.kind === 'modifier') {
    assert.equal(winMod.rule.fromKey, KEY_LEFT_COMMAND);
    assert.equal(winMod.rule.toKey, KEY_LEFT_OPTION);
  }

  const macDel = parseEquation('Ctrl+H = Delete', 'macos');
  assert.equal(macDel.ok, true);
  if (macDel.ok && macDel.rule.kind === 'chord') {
    assert.equal(macDel.rule.toKey, KEY_DELETE);
  }
});

test('Windows compatibility validation rejects app filters, tapHold, and reserved chords without stripping', () => {
  const validWin = compileActiveRules(
    [
      { kind: 'modifier', fromKey: KEY_CAPS_LOCK, toKey: KEY_ESCAPE },
      { kind: 'chord', fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: KEY_DELETE, toModifiers: 0 },
    ],
    'windows',
  );
  assert.equal(validWin.ok, true);
  if (validWin.ok) {
    assert.equal(validWin.rules.length, 1);
    assert.equal(validWin.modifierRemaps.length, 1);
    assert.equal(validWin.tapHoldRules.length, 0);
  }

  const tapHoldRule: RuleSpec = {
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeldKeys: [KEY_LEFT_CONTROL],
  };
  assert.deepEqual(checkRulePlatformCompatibility(tapHoldRule, 'windows'), {
    compatible: false,
    issues: ['windowsTapHoldUnsupported'],
  });
  const compiledTapHold = compileActiveRules([tapHoldRule], 'windows');
  assert.equal(compiledTapHold.ok, false);
  if (!compiledTapHold.ok) assert.equal(compiledTapHold.code, 'windowsTapHoldUnsupported');

  const scopedChord: RuleSpec = {
    kind: 'chord',
    fromKey: 0x26,
    fromModifiers: MOD_CONTROL,
    toKey: 0x7d,
    toModifiers: 0,
    frontmostApplicationIf: ['com.apple.Terminal'],
  };
  const scopedMod: RuleSpec = {
    kind: 'modifier',
    fromKey: KEY_CAPS_LOCK,
    toKey: KEY_LEFT_CONTROL,
    frontmostApplicationUnless: ['com.apple.dt.Xcode'],
  };
  for (const rule of [scopedChord, scopedMod]) {
    const compat = checkRulePlatformCompatibility(rule, 'windows');
    assert.equal(compat.compatible, false);
    assert.deepEqual(compat.issues, ['windowsAppConditionUnsupported']);
    const compiled = compileActiveRules([rule], 'windows');
    assert.equal(compiled.ok, false);
    if (!compiled.ok) assert.equal(compiled.code, 'windowsAppConditionUnsupported');
  }

  const reservedCases: Array<{ rule: RuleSpec; expected: string }> = [
    {
      rule: {
        kind: 'chord',
        fromKey: KEY_FORWARD_DELETE,
        fromModifiers: MOD_CONTROL | MOD_OPTION,
        toKey: KEY_ESCAPE,
        toModifiers: 0,
      },
      expected: 'windowsReservedCtrlAltDel',
    },
    {
      rule: {
        kind: 'chord',
        fromKey: KEY_ESCAPE,
        fromModifiers: MOD_CONTROL,
        toKey: KEY_FORWARD_DELETE,
        toModifiers: MOD_CONTROL | MOD_OPTION | MOD_SHIFT,
      },
      expected: 'windowsReservedCtrlAltDel',
    },
    {
      rule: {
        kind: 'chord',
        fromKey: KEY_L,
        fromModifiers: MOD_COMMAND,
        toKey: KEY_ESCAPE,
        toModifiers: 0,
      },
      expected: 'windowsReservedWinL',
    },
    {
      rule: {
        kind: 'chord',
        fromKey: 0x05,
        fromModifiers: MOD_CONTROL,
        toKey: KEY_L,
        toModifiers: MOD_COMMAND,
      },
      expected: 'windowsReservedWinL',
    },
  ];
  for (const { rule, expected } of reservedCases) {
    const res = compileActiveRules([rule], 'windows');
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, expected);
    assert.equal(compileActiveRules([rule], 'macos').ok, true);
  }

  const allowedWinLVariants: RuleSpec[] = [
    {
      kind: 'chord',
      fromKey: KEY_L,
      fromModifiers: MOD_COMMAND | MOD_SHIFT,
      toKey: KEY_ESCAPE,
      toModifiers: 0,
    },
    {
      kind: 'chord',
      fromKey: KEY_L,
      fromModifiers: MOD_COMMAND | MOD_CONTROL,
      toKey: KEY_ESCAPE,
      toModifiers: 0,
    },
    {
      kind: 'chord',
      fromKey: KEY_L,
      fromModifiers: MOD_COMMAND | MOD_OPTION,
      toKey: KEY_ESCAPE,
      toModifiers: 0,
    },
    {
      kind: 'chord',
      fromKey: 0x05,
      fromModifiers: MOD_CONTROL,
      toKey: KEY_L,
      toModifiers: MOD_COMMAND | MOD_SHIFT,
    },
  ];
  for (const rule of allowedWinLVariants) {
    assert.equal(compileActiveRules([rule], 'windows').ok, true);
  }
});

test('Windows presets compile cleanly on Windows and exclude tapHold, app filters, and macOS-only presets', () => {
  const winPresets = getPresetsForPlatform('windows');
  assert.equal(winPresets, WINDOWS_KEY_PRESETS);
  assert.ok(winPresets.length >= 6);
  assert.equal(winPresets.some((p) => p.id === 'capslock-to-esc'), true);
  assert.equal(winPresets.some((p) => p.id === 'capslock-to-ctrl'), true);
  assert.equal(winPresets.some((p) => p.id === 'windows-editing'), false);

  for (const preset of winPresets) {
    const res = compileActiveRules(preset.rules, 'windows');
    assert.equal(res.ok, true, 'Windows preset failed to compile: ' + preset.id);
    if (res.ok) {
      assert.equal(res.tapHoldRules.length, 0);
    }
    for (const rule of preset.rules) {
      assert.equal(rule.frontmostApplicationIf, undefined);
      assert.equal(rule.frontmostApplicationUnless, undefined);
    }
  }

  const sampleRules: RuleSpec[] = [
    { kind: 'modifier', fromKey: KEY_RIGHT_COMMAND, toKey: KEY_RIGHT_OPTION },
    { kind: 'chord', fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: KEY_DELETE, toModifiers: 0 },
  ];
  const winLease = buildLeaseRequest(sampleRules, {
    summaryText: 'Remap 2 global keyboard shortcuts on Windows',
    platform: 'windows',
  });
  const macLease = buildLeaseRequest(sampleRules, {
    summaryText: 'Remap 2 global keyboard shortcuts on macOS',
    platform: 'macos',
  });
  assert.deepEqual(winLease.details, ['Right Win → Right Alt', 'Ctrl+H → Backspace']);
  assert.deepEqual(macLease.details, ['Right Cmd → Right Option', 'Ctrl+H → Delete']);
  assert.equal(winLease.scopeDigest, computeScopeDigest(sampleRules));
  assert.equal(winLease.scopeDigest, macLease.scopeDigest);
});
