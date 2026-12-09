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
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  buildLeaseRequest,
  computeScopeDigest,
  KEY_CAPS_LOCK,
  KEY_ESCAPE,
  KEY_LEFT_CONTROL,
  KEY_RIGHT_COMMAND,
  KEY_RIGHT_CONTROL,
  KEY_RIGHT_OPTION,
  MAX_DETAIL_BYTES,
  MAX_DETAILS_COUNT,
  MAX_RULES,
  MAX_SCOPE_DIGEST_BYTES,
  MAX_SUMMARY_BYTES,
  MOD_COMMAND,
  MOD_CONTROL,
  MOD_HYPER,
  sha256Hex,
  truncateUtf8,
  utf8ByteLength,
  type KeyMappingRule,
  type RuleSpec,
} from '../src/keymap.ts';

test('pure-JS sha256Hex matches Node crypto SHA-256', () => {
  for (const sample of ['', 'abc', 'maka-keymapping-v0.4.0', '全局快捷键映射 🎹✨']) {
    const expected = createHash('sha256').update(sample, 'utf8').digest('hex');
    assert.equal(sha256Hex(sample), expected);
  }
});

test('computeScopeDigest is deterministic, order-independent, v1-compatible, and sensitive to v2 fields', () => {
  const a: KeyMappingRule = { fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: 0x7b, toModifiers: 0 };
  const b: KeyMappingRule = { fromKey: 0x26, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0 };
  const c: KeyMappingRule = { fromKey: 0x08, fromModifiers: MOD_CONTROL, toKey: 0x08, toModifiers: MOD_COMMAND };

  const d1 = computeScopeDigest([a, b]);
  const d2 = computeScopeDigest([b, a]);
  const d3 = computeScopeDigest([a, b, c]);

  assert.ok(d1.startsWith('km-v1-'));
  assert.equal(d1, d2, 'rule ordering must not change scopeDigest');
  assert.notEqual(d1, d3, 'adding a rule must produce a new scopeDigest');
  assert.ok(utf8ByteLength(d1) > 0 && utf8ByteLength(d1) <= MAX_SCOPE_DIGEST_BYTES);

  // v2 rules produce km-v2- digest and distinguish side-specific modifiers, timeouts, and app scopes
  const tapLeft: RuleSpec = {
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeldKeys: [KEY_LEFT_CONTROL],
    aloneTimeoutMs: 250,
    frontmostApplicationIf: ['com.apple.Terminal', 'com.googlecode.iterm2'],
  };
  const tapLeftReorderedApps: RuleSpec = {
    ...tapLeft,
    frontmostApplicationIf: ['COM.GOOGLECODE.ITERM2', 'com.apple.terminal'],
  };
  const tapRight: RuleSpec = {
    ...tapLeft,
    toWhileHeldKeys: [KEY_RIGHT_CONTROL],
  };
  const tapHyper: RuleSpec = {
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeld: MOD_HYPER,
    aloneTimeoutMs: 250,
    frontmostApplicationIf: ['com.apple.Terminal', 'com.googlecode.iterm2'],
  };
  const modRemap: RuleSpec = {
    kind: 'modifier',
    fromKey: KEY_RIGHT_COMMAND,
    toKey: KEY_RIGHT_OPTION,
  };

  const v2a = computeScopeDigest([tapLeft, modRemap]);
  const v2b = computeScopeDigest([modRemap, tapLeftReorderedApps]);
  const v2Right = computeScopeDigest([tapRight, modRemap]);
  const v2Hyper = computeScopeDigest([tapHyper, modRemap]);

  assert.ok(v2a.startsWith('km-v2-'));
  assert.equal(v2a, v2b, 'normalized bundle ID order/case and rule order must be invariant');
  assert.notEqual(v2a, v2Right, 'changing held modifier side must change digest');
  assert.notEqual(v2a, v2Hyper, 'changing held modifiers to Hyper must change digest');
  assert.ok(utf8ByteLength(v2a) <= MAX_SCOPE_DIGEST_BYTES);
});

test('buildLeaseRequest strictly enforces #7673/#7724 UTF-8 byte limits for v2 rules and long bundle lists', () => {
  const rules: RuleSpec[] = [
    {
      kind: 'tapHold',
      fromKey: KEY_CAPS_LOCK,
      toIfAlone: { key: KEY_ESCAPE },
      toWhileHeld: MOD_HYPER,
      frontmostApplicationIf: Array.from({ length: 12 }, (_, i) => 'com.very.long.company.application.identifier.' + i),
    },
    {
      kind: 'modifier',
      fromKey: KEY_RIGHT_COMMAND,
      toKey: KEY_RIGHT_OPTION,
      frontmostApplicationUnless: ['com.apple.dt.Xcode'],
    },
  ];
  for (const key of [0x00, 0x08, 0x09, 0x35]) {
    for (let mods = 0; mods < 16; mods++) {
      if (rules.length >= MAX_RULES) break;
      rules.push({ kind: 'chord', fromKey: key, fromModifiers: mods, toKey: 0x00, toModifiers: (mods + 1) % 16 });
    }
  }
  assert.equal(rules.length, MAX_RULES);

  const req = buildLeaseRequest(rules, {
    summaryText: '全局快捷键映射规则说明🎹'.repeat(40),
    formatMoreRules: (n) => ('以及另外 ' + String(n) + ' 条极其冗长的全局键盘映射规则说明🎹').repeat(10),
  });

  assert.equal(req.capability, 'keyMapping');
  assert.ok(req.summary.length > 0);
  assert.ok(utf8ByteLength(req.summary) <= MAX_SUMMARY_BYTES);
  assert.equal(req.details.length, MAX_DETAILS_COUNT);
  for (const line of req.details) {
    assert.ok(line.trim().length > 0);
    assert.ok(utf8ByteLength(line) <= MAX_DETAIL_BYTES);
  }
  assert.ok(utf8ByteLength(req.scopeDigest) <= MAX_SCOPE_DIGEST_BYTES);
});

test('truncateUtf8 preserves valid UTF-8 code points without splitting surrogate pairs', () => {
  const emojis = '🎹⌨️🚀'.repeat(20);
  const truncated = truncateUtf8(emojis, 32);
  assert.ok(utf8ByteLength(truncated) <= 32);
  assert.equal(Buffer.from(truncated, 'utf8').toString('utf8'), truncated);
});
