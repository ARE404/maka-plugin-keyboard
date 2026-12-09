#!/usr/bin/env node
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
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const makaCli = process.env.MAKA_CLI || 'maka';

const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(root, 'maka.extension.json'), 'utf8'));
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.id, 'maka.keyboard');
assert.ok(
  typeof packageJson.version === 'string' && packageJson.version.trim().length > 0,
  'package.json must declare a non-empty version',
);
assert.equal(
  manifest.version,
  packageJson.version,
  'maka.extension.json version must match package.json version for #7722 update detection',
);
assert.equal(manifest.icon, 'command');
assert.equal(manifest.application.ui.module, 'ui.js');
assert.deepEqual(manifest.application.ui.desktopCapabilities, ['keyMapping']);
assert.equal(manifest.application.ui.contributions.preferences.kind, 'settings');
assert.equal(manifest.application.ui.contributions.tool.kind, 'view');
assert.equal(manifest.application.ui.contributions.tool.contract, 'maka.quick-launcher.tool');
assert.equal(manifest.application.ui.contributions.events, undefined, 'deprecated events panel must be removed');

const expectedLocales = [
  'zh-CN',
  'zh-TW',
  'zh-HK',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
  'pt-BR',
  'ru',
  'it',
];
for (const loc of expectedLocales) {
  assert.ok(manifest.localizations[loc]?.displayName, `missing displayName for ${loc}`);
  assert.ok(manifest.localizations[loc]?.description, `missing description for ${loc}`);
  assert.ok(
    manifest.application.ui.contributions.preferences.title.translations[loc],
    `missing preferences title translation for ${loc}`,
  );
}

// Verify staged manifest exists and matches source manifest version (#7722).
const stagedManifestPath = join(root, 'dist', 'stage', 'maka.extension.json');
const stagedManifest = JSON.parse(readFileSync(stagedManifestPath, 'utf8'));
assert.equal(stagedManifest.id, manifest.id, 'staged manifest id mismatch');
assert.equal(stagedManifest.version, packageJson.version, 'staged manifest version mismatch');

// Verify staged ui.js exists, parses cleanly, and has zero deprecated #7511 custom native components.
const uiPath = join(root, 'dist', 'stage', 'ui.js');
assert.ok(statSync(uiPath).size > 1000, 'ui.js bundle looks unexpectedly small');
const uiSrc = readFileSync(uiPath, 'utf8');
for (const deprecated of [
  'maka.keyMappingLease',
  'maka.keyMapping',
  'maka.keyRecorder',
  'maka.keyEvents',
]) {
  assert.ok(
    !uiSrc.includes(deprecated),
    `ui.js must not reference deprecated #7511 component ${deprecated}`,
  );
}
execFileSync(process.execPath, ['--check', uiPath], { stdio: 'inherit' });

// Verify plugin.maka-plugin passes maka application inspect-package.
const pluginPath = join(root, 'dist', 'plugin.maka-plugin');
assert.ok(statSync(pluginPath).size > 1000, 'plugin.maka-plugin looks unexpectedly small');
const inspectOut = execFileSync(
  makaCli,
  ['application', 'inspect-package', '--package', pluginPath],
  { cwd: root, encoding: 'utf8' },
);
assert.ok(inspectOut.includes('maka.keyboard'), 'inspect-package output missing package id');
console.log('Bundle check passed:', inspectOut.trim());
