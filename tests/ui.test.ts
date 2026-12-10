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
import { mkdtempSync, rmSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const makaCli = process.env.MAKA_CLI || 'maka';

type MockHarness = {
  platform: { os: string; idiom: string; locale: string };
  cleanups: (() => void)[];
  storage: Map<string, string>;
};

const harness: MockHarness = {
  platform: { os: 'macos', idiom: 'desktop', locale: 'en' },
  cleanups: [],
  storage: new Map<string, string>(),
};

(globalThis as Record<string, unknown>).__makaUiTestHarness = harness;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'nsh:rt' || specifier === 'nsh' || specifier === 'nsh/base') {
      return { url: `maka-mock:///${specifier}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'maka-mock:///nsh:rt') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export function target() {}
          export function setup() {}
          export function element(tag) { return { kind: 'element', tag, props: {}, children: [] }; }
          export function text(val) { return { kind: 'text', value: val }; }
          export function prop(el, key, val) { if (el && el.props) el.props[key] = val; }
          export function bindProp(el, key, fn) {
            const val = typeof fn === 'function' ? fn() : fn;
            if (el && el.props) el.props[key] = val;
          }
          export function insert(parent, val) {
            const resolved = typeof val === 'function' ? val() : val;
            if (parent && Array.isArray(parent.children)) parent.children.push(resolved);
            return resolved;
          }
          export function append(parent, child) {
            if (parent && Array.isArray(parent.children)) parent.children.push(child);
            return child;
          }
          export function cond(whenFn, thenFn, elseFn) {
            const ok = typeof whenFn === 'function' ? Boolean(whenFn()) : Boolean(whenFn);
            return ok
              ? (typeof thenFn === 'function' ? thenFn() : thenFn)
              : (typeof elseFn === 'function' ? elseFn() : elseFn ?? null);
          }
          export function each(listFn) {
            const items = typeof listFn === 'function' ? listFn() : listFn;
            return { kind: 'each', count: Array.isArray(items) ? items.length : 0 };
          }
          export function component(fn, props) {
            return typeof fn === 'function' ? fn(props) : { kind: 'element', tag: fn, props };
          }
        `,
      };
    }
    if (url === 'maka-mock:///nsh') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          const h = globalThis.__makaUiTestHarness;
          export const platform = h.platform;
          export function cleanup(fn) { h.cleanups.push(fn); }
          export function signal(initial) {
            let value = initial;
            const getter = () => value;
            getter.set = (next) => { value = next; };
            return getter;
          }
          export function colorScheme() { return 'light'; }
          export const Storage = {
            async getItem(key) { return h.storage.has(key) ? h.storage.get(key) : null; },
            async setItem(key, val) { h.storage.set(key, val); },
            async removeItem(key) { h.storage.delete(key); },
          };
          export function View(props) { return { kind: 'View', props }; }
          export function Text(props) { return { kind: 'Text', props }; }
          export function Scroll(props) { return { kind: 'Scroll', props }; }
          export function Canvas(props) { return { kind: 'Canvas', props }; }
          export class Path2D {
            moveTo() {}
            lineTo() {}
            arc() {}
            closePath() {}
          }
        `,
      };
    }
    if (url === 'maka-mock:///nsh/base') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export function Button(props) { return { kind: 'Button', props }; }
          export function Input(props) { return { kind: 'Input', props }; }
        `,
      };
    }
    return nextLoad(url, context);
  },
});

let buildWorkDir = '';
let uiModule: {
  activate: (context: unknown) => {
    prepareReload: () => Promise<null>;
    exports: {
      preferences: {
        kind: string;
        search: () => readonly { id: string; title: string; keywords: readonly string[]; group: string }[];
        render: (props?: unknown) => unknown;
      };
      tool: {
        kind: string;
        contract: string;
        render: (props: {
          context?: unknown;
          runtime?: unknown;
          readonly input: unknown;
        }) => unknown;
      };
    };
  };
};

before(async () => {
  buildWorkDir = mkdtempSync(join(tmpdir(), 'maka-keyboard-ui-test-'));
  execFileSync(
    makaCli,
    ['application', 'build-ui', '--entry', join(root, 'src', 'ui.tsx'), '--output', buildWorkDir],
    { cwd: root, stdio: 'pipe' },
  );
  uiModule = await import(pathToFileURL(join(buildWorkDir, 'bundle.js')).href);
});

after(() => {
  while (harness.cleanups.length > 0) {
    harness.cleanups.pop()?.();
  }
  hooks.deregister();
  delete (globalThis as Record<string, unknown>).__makaUiTestHarness;
  if (buildWorkDir) {
    rmSync(buildWorkDir, { recursive: true, force: true });
  }
});

function activateWithMockDesktop(opts?: {
  readonly supported?: boolean;
  readonly initialStorage?: string;
}) {
  harness.storage.clear();
  if (opts?.initialStorage !== undefined) {
    harness.storage.set('maka.keyboard.rules', opts.initialStorage);
  }
  const supported = opts?.supported ?? true;
  const activation = uiModule.activate({
    desktop: {
      leases: {
        async request() {
          return { status: 'denied', reason: supported ? 'userDenied' : 'unsupported' };
        },
        async revoke() {
          return { revoked: false };
        },
        async status() {
          return {
            supported,
            declared: true,
            active: false,
            leaseId: null,
            summary: null,
            scopeDigest: null,
            grantedAtMs: null,
          };
        },
        onRevoked() {
          return () => {};
        },
      },
      keyMapping: {
        async status() {
          return {
            supported,
            status: supported ? 'inactive' : 'unsupported',
            ruleCount: 0,
            activeLeaseId: null,
          };
        },
        async apply() {
          return {
            supported,
            status: supported ? 'inactive' : 'unsupported',
            ruleCount: 0,
            activeLeaseId: null,
          };
        },
        async deactivate() {
          return {
            supported,
            status: supported ? 'inactive' : 'unsupported',
            ruleCount: 0,
            activeLeaseId: null,
          };
        },
      },
    },
  });
  return {
    activation,
    dispose() {
      while (harness.cleanups.length > 0) {
        harness.cleanups.pop()?.();
      }
    },
  };
}

test('exports.tool.render destructures { input } from RuntimeView props and calls input.attach on macOS desktop', () => {
  harness.platform.os = 'macos';
  harness.platform.idiom = 'desktop';

  const { activation, dispose } = activateWithMockDesktop();
  try {
    const { tool } = activation.exports;
    assert.equal(tool.kind, 'view');
    assert.equal(tool.contract, 'maka.quick-launcher.tool');

    let attached: {
      entries(): readonly { id: string; title: string; run(): void }[];
      items?(): readonly { id: string; detail?: string; run(): void }[];
    } | null = null;
    let currentQuery = 'remap ctrl+j = down';
    let openedSettings = 0;
    const reports: string[] = [];

    const quickToolInput = {
      query: () => currentQuery,
      report: (msg: string) => {
        reports.push(msg);
      },
      openSettings: () => {
        openedSettings += 1;
      },
      attach: (registration: NonNullable<typeof attached>) => {
        attached = registration;
      },
    };

    // Match Maka RuntimeView.tsx contract: passes { context, runtime, get input() }
    const runtimeViewProps = {
      context: { instanceId: 'test' },
      runtime: { id: 'test-runtime' },
      get input() {
        return quickToolInput;
      },
    };

    const rendered = tool.render(runtimeViewProps);
    assert.equal(rendered, null);
    assert.ok(attached, 'tool.render must destructure { input } and invoke input.attach(...)');

    const entries = attached.entries();
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.id, 'remap');
    entries[0]?.run();
    assert.equal(openedSettings, 1);

    const items = attached.items?.() ?? [];
    assert.equal(items.length, 1);
    assert.equal(items[0]?.id, 'add-equation');

    currentQuery = 'unrelated query';
    assert.deepEqual(attached.items?.(), []);
    assert.deepEqual(reports, []);
  } finally {
    dispose();
  }
});

test('exports.tool.render attaches on macOS and Windows desktop, and skips Linux or terminal', () => {
  const { activation, dispose } = activateWithMockDesktop();
  try {
    const { tool } = activation.exports;
    let attachCalls = 0;
    const runtimeViewProps = {
      context: {},
      runtime: {},
      get input() {
        return {
          query: () => '',
          report: () => {},
          attach: () => {
            attachCalls += 1;
          },
        };
      },
    };

    harness.platform.os = 'linux';
    harness.platform.idiom = 'desktop';
    assert.equal(tool.render(runtimeViewProps), null);
    assert.equal(attachCalls, 0);

    harness.platform.os = 'macos';
    harness.platform.idiom = 'terminal';
    assert.equal(tool.render(runtimeViewProps), null);
    assert.equal(attachCalls, 0);

    harness.platform.os = 'windows';
    harness.platform.idiom = 'terminal';
    assert.equal(tool.render(runtimeViewProps), null);
    assert.equal(attachCalls, 0);

    harness.platform.os = 'windows';
    harness.platform.idiom = 'desktop';
    assert.equal(tool.render(runtimeViewProps), null);
    assert.equal(attachCalls, 1);
  } finally {
    harness.platform.os = 'macos';
    harness.platform.idiom = 'desktop';
    dispose();
  }
});

test('Windows desktop launcher formats Windows keycaps, blocks reserved chords, and handles older unsupported hosts', async () => {
  harness.platform.os = 'windows';
  harness.platform.idiom = 'desktop';

  const supportedRun = activateWithMockDesktop({ supported: true });
  try {
    await new Promise((r) => setTimeout(r, 10));
    let attached: {
      entries(): readonly { id: string; title: string; run(): void }[];
      items?(): readonly { id: string; detail?: string; run(): void }[];
    } | null = null;
    let currentQuery = 'remap ctrl+h = backspace';
    supportedRun.activation.exports.tool.render({
      input: {
        query: () => currentQuery,
        report: () => {},
        openSettings: () => {},
        attach: (reg: NonNullable<typeof attached>) => {
          attached = reg;
        },
      },
    });
    assert.ok(attached);

    const validItems = attached.items?.() ?? [];
    assert.equal(validItems.length, 1);
    assert.equal(validItems[0]?.id, 'add-equation');
    assert.equal(validItems[0]?.detail, 'Ctrl+H → Backspace');

    currentQuery = 'remap win+shift+l = f1';
    const winShiftLItems = attached.items?.() ?? [];
    assert.equal(winShiftLItems.length, 1);
    assert.equal(winShiftLItems[0]?.id, 'add-equation');
    assert.equal(winShiftLItems[0]?.detail, 'Shift+Win+L → F1');

    currentQuery = 'remap ctrl+alt+delete = f1';
    const cadItems = attached.items?.() ?? [];
    assert.equal(cadItems.length, 1);
    assert.equal(cadItems[0]?.id, 'incompatible-equation');

    currentQuery = 'remap win+l = esc';
    const winLItems = attached.items?.() ?? [];
    assert.equal(winLItems.length, 1);
    assert.equal(winLItems[0]?.id, 'incompatible-equation');
  } finally {
    supportedRun.dispose();
  }

  const oldHostRun = activateWithMockDesktop({ supported: false });
  try {
    await new Promise((r) => setTimeout(r, 10));
    let attached: {
      items?(): readonly { id: string; detail?: string; run(): void }[];
    } | null = null;
    oldHostRun.activation.exports.tool.render({
      input: {
        query: () => 'remap capslock = esc',
        report: () => {},
        attach: (reg: NonNullable<typeof attached>) => {
          attached = reg;
        },
      },
    });
    assert.ok(attached);
    const items = attached.items?.() ?? [];
    assert.equal(items.length, 1);
    assert.equal(items[0]?.id, 'unsupported-host');
    assert.ok(oldHostRun.activation.exports.preferences.render());
  } finally {
    oldHostRun.dispose();
  }
  const storedMacRules = JSON.stringify({
    version: 3,
    rules: [
      {
        id: 'mac-only-1',
        kind: 'tapHold',
        fromKey: 0x39,
        toIfAlone: { key: 0x35 },
        toWhileHeldKeys: [0x3b],
        aloneTimeoutMs: 250,
        frontmostApplicationIf: ['com.apple.Terminal'],
        enabled: true,
      },
    ],
  });
  const storedRun = activateWithMockDesktop({
    supported: true,
    initialStorage: storedMacRules,
  });
  try {
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(storedRun.activation.exports.preferences.render());
    const persisted = JSON.parse(harness.storage.get('maka.keyboard.rules')!);
    assert.equal(persisted.rules.length, 1);
    assert.deepEqual(persisted.rules[0].frontmostApplicationIf, ['com.apple.Terminal']);
  } finally {
    harness.platform.os = 'macos';
    harness.platform.idiom = 'desktop';
    storedRun.dispose();
  }
});

test('exports.preferences renders settings view cleanly with or without host wrapper props', () => {
  harness.platform.os = 'macos';
  harness.platform.idiom = 'desktop';

  const { activation, dispose } = activateWithMockDesktop();
  try {
    const { preferences } = activation.exports;
    assert.equal(preferences.kind, 'settings');

    const searchItems = preferences.search();
    assert.equal(searchItems.length, 1);
    assert.equal(searchItems[0]?.id, 'keyboard.remap');

    const renderedNoArgs = preferences.render();
    assert.ok(renderedNoArgs, 'preferences.render() should return a root element');

    const renderedWithHostProps = preferences.render({
      context: { instanceId: 'settings-test' },
      runtime: { id: 'settings-runtime' },
    });
    assert.ok(
      renderedWithHostProps,
      'preferences.render({ context, runtime }) should return a root element',
    );
  } finally {
    dispose();
  }
});
