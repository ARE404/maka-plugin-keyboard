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
  MAX_DETAIL_BYTES,
  MAX_DETAILS_COUNT,
  MAX_RULES,
  MAX_SCOPE_DIGEST_BYTES,
  MAX_SUMMARY_BYTES,
  MOD_COMMAND,
  MOD_CONTROL,
  sha256Hex,
  truncateUtf8,
  utf8ByteLength,
  type KeyMappingRule,
} from '../src/keymap.ts';

test('pure-JS sha256Hex matches Node crypto SHA-256', () => {
  for (const sample of ['', 'abc', 'maka-keymapping-v0.3.0', '全局快捷键映射 🎹✨']) {
    const expected = createHash('sha256').update(sample, 'utf8').digest('hex');
    assert.equal(sha256Hex(sample), expected);
  }
});

test('computeScopeDigest is deterministic, order-independent, and <= 128B', () => {
  const a: KeyMappingRule = { fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: 0x7b, toModifiers: 0 };
  const b: KeyMappingRule = { fromKey: 0x26, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0 };
  const c: KeyMappingRule = { fromKey: 0x08, fromModifiers: MOD_CONTROL, toKey: 0x08, toModifiers: MOD_COMMAND };

  const d1 = computeScopeDigest([a, b]);
  const d2 = computeScopeDigest([b, a]);
  const d3 = computeScopeDigest([a, b, c]);

  assert.equal(d1, d2, 'rule ordering must not change scopeDigest');
  assert.notEqual(d1, d3, 'adding a rule must produce a new scopeDigest');
  assert.ok(utf8ByteLength(d1) > 0 && utf8ByteLength(d1) <= MAX_SCOPE_DIGEST_BYTES);
});

test('buildLeaseRequest strictly enforces #7673 UTF-8 byte limits and details.length <= 8', () => {
  // Stress test with MAX_RULES (64) rules and long multi-byte CJK/emoji summary + footer
  const rules: KeyMappingRule[] = [];
  for (const key of [0x00, 0x08, 0x09, 0x35]) {
    for (let mods = 0; mods < 16; mods++) {
      rules.push({ fromKey: key, fromModifiers: mods, toKey: 0x00, toModifiers: (mods + 1) % 16 });
    }
  }
  assert.equal(rules.length, MAX_RULES);

  const req = buildLeaseRequest(rules, {
    summaryText: '全局快捷键映射规则说明🎹'.repeat(40),
    formatMoreRules: (n) => `以及另外 ${n} 条极其冗长的全局键盘映射规则说明🎹`.repeat(10),
  });

  assert.equal(req.capability, 'keyMapping');
  assert.ok(req.summary.length > 0);
  assert.ok(
    utf8ByteLength(req.summary) <= MAX_SUMMARY_BYTES,
    `summary exceeded 256B: ${utf8ByteLength(req.summary)}`,
  );
  assert.equal(req.details.length, MAX_DETAILS_COUNT);
  for (const line of req.details) {
    assert.ok(line.trim().length > 0);
    assert.ok(
      utf8ByteLength(line) <= MAX_DETAIL_BYTES,
      `detail exceeded 160B: ${utf8ByteLength(line)}`,
    );
  }
  assert.ok(
    utf8ByteLength(req.scopeDigest) <= MAX_SCOPE_DIGEST_BYTES,
    `scopeDigest exceeded 128B: ${utf8ByteLength(req.scopeDigest)}`,
  );
});

test('truncateUtf8 preserves valid UTF-8 code points without splitting surrogate pairs', () => {
  const emojis = '🎹⌨️🚀'.repeat(20);
  const truncated = truncateUtf8(emojis, 32);
  assert.ok(utf8ByteLength(truncated) <= 32);
  // Ensure no unpaired surrogates
  assert.equal(Buffer.from(truncated, 'utf8').toString('utf8'), truncated);
});
