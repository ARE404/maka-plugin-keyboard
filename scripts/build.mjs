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

import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const makaCli = process.env.MAKA_CLI || 'maka';

const work = mkdtempSync(join(tmpdir(), 'maka-keyboard-build-'));
try {
  const stageDir = join(root, 'dist', 'stage');
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });

  // 1. Build UI bundle via maka application build-ui
  const uiOutDir = join(work, 'ui');
  execFileSync(
    makaCli,
    ['application', 'build-ui', '--entry', join(root, 'src', 'ui.tsx'), '--output', uiOutDir],
    { cwd: root, stdio: 'inherit' },
  );
  copyFileSync(join(uiOutDir, 'bundle.js'), join(stageDir, 'ui.js'));
  copyFileSync(join(root, 'maka.extension.json'), join(stageDir, 'maka.extension.json'));

  // 2. Validate staged package with maka application inspect-package
  execFileSync(makaCli, ['application', 'inspect-package', '--package', stageDir], {
    cwd: root,
    stdio: 'inherit',
  });

  // 3. Export immutable plugin.maka-plugin archive
  const tmpPlugin = join(work, 'plugin.maka-plugin');
  execFileSync(
    makaCli,
    ['application', 'export-package', '--package', stageDir, '--output', tmpPlugin],
    { cwd: root, stdio: 'inherit' },
  );

  const outPlugin = join(root, 'dist', 'plugin.maka-plugin');
  rmSync(outPlugin, { force: true });
  try {
    renameSync(tmpPlugin, outPlugin);
  } catch {
    copyFileSync(tmpPlugin, outPlugin);
    rmSync(tmpPlugin, { force: true });
  }

  const size = statSync(outPlugin).size;
  console.log(`Built ${outPlugin} (${size} bytes)`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
