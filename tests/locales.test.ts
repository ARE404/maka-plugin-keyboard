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
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  LOCALE_CATALOGS,
  normalizeLocale,
  SUPPORTED_LOCALES,
  tr,
} from '../src/locales.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function extractPlaceholders(text: string): string[] {
  return [...text.matchAll(/\{[a-zA-Z0-9_]+\}/g)].map((m) => m[0]).sort();
}

test('all 12 locales exist and cover every key and placeholder from en', () => {
  assert.equal(SUPPORTED_LOCALES.length, 12);
  assert.ok(SUPPORTED_LOCALES.includes('zh-HK'));

  const enKeys = Object.keys(LOCALE_CATALOGS.en).sort();
  assert.ok(enKeys.length >= 60);

  for (const locale of SUPPORTED_LOCALES) {
    const catalog = LOCALE_CATALOGS[locale];
    assert.ok(catalog, `missing catalog for ${locale}`);
    const keys = Object.keys(catalog).sort();
    assert.deepEqual(keys, enKeys, `key mismatch in locale ${locale}`);
    for (const key of enKeys) {
      const value = catalog[key]!;
      assert.ok(typeof value === 'string' && value.trim().length > 0, `empty translation ${locale}[${key}]`);
      assert.deepEqual(
        extractPlaceholders(value),
        extractPlaceholders(LOCALE_CATALOGS.en[key]!),
        `placeholder mismatch in ${locale}[${key}]`,
      );
    }
  }
});

test('normalizeLocale and tr interpolation work for regional tags', () => {
  assert.equal(normalizeLocale('zh_HK'), 'zh-HK');
  assert.equal(normalizeLocale('zh-MO'), 'zh-HK');
  assert.equal(normalizeLocale('zh-Hant-TW'), 'zh-TW');
  assert.equal(normalizeLocale('zh-Hans-CN'), 'zh-CN');
  assert.equal(normalizeLocale('pt'), 'pt-BR');
  assert.equal(normalizeLocale('ja-JP'), 'ja');
  assert.equal(normalizeLocale('unknown-XX'), 'en');

  assert.equal(tr('Active · {count} rules', { count: 3 }, 'zh-CN'), '运行中 · 3 条规则');
  assert.equal(tr('Active · {count} rules', { count: 3 }, 'en'), 'Active · 3 rules');
});

test('maka.extension.json version matches package.json and covers all 11 non-English localizations cleanly', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(join(root, 'maka.extension.json'), 'utf8'));
  assert.equal(manifest.version, pkg.version);
  const nonEn = SUPPORTED_LOCALES.filter((l) => l !== 'en');
  for (const locale of nonEn) {
    assert.ok(manifest.localizations[locale]?.displayName, `manifest missing displayName for ${locale}`);
    assert.ok(manifest.localizations[locale]?.description, `manifest missing description for ${locale}`);
    assert.ok(
      !/keyMapping|event tap|CGEventTap/i.test(manifest.localizations[locale].description),
      `internal jargon in manifest description for ${locale}`,
    );
    assert.ok(
      manifest.application.ui.contributions.preferences.title.translations[locale],
      `manifest missing preferences title translation for ${locale}`,
    );
  }
});

test('all 12 locale catalogs contain zero internal jargon leaks', () => {
  for (const locale of SUPPORTED_LOCALES) {
    for (const [key, value] of Object.entries(LOCALE_CATALOGS[locale])) {
      assert.ok(
        !/keyMapping|event tap|CGEventTap/i.test(value),
        `internal jargon leaked in ${locale}[${key}]: ${value}`,
      );
    }
  }
});
