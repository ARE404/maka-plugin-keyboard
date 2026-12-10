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
  createKeyboardController,
  type DesktopLease,
  type DesktopLeaseRequestResult,
  type DesktopLeaseRevokedEvent,
  type DesktopLeaseRevokeReason,
  type DesktopLeasesApi,
  type KeyMappingApi,
  type KeyMappingApplyRequest,
  type KeyMappingStatus,
  type StorageLike,
} from '../src/controller.ts';
import {
  isPresetEnabled,
  KEY_CAPS_LOCK,
  KEY_DELETE,
  KEY_ESCAPE,
  KEY_FORWARD_DELETE,
  KEY_L,
  KEY_LEFT_CONTROL,
  KEY_PRESETS,
  KEY_RIGHT_COMMAND,
  KEY_RIGHT_OPTION,
  MAX_RULES,
  MOD_COMMAND,
  MOD_CONTROL,
  MOD_HYPER,
  MOD_OPTION,
  WINDOWS_KEY_PRESETS,
} from '../src/keymap.ts';

function createMocks(
  initialRaw?: string,
  opts?: {
    readonly loadDelayMs?: number;
    readonly platform?: string;
    readonly leaseSupported?: boolean;
    readonly mappingSupported?: boolean;
    readonly omitDesktopApis?: boolean;
  },
) {
  const store = new Map<string, string>();
  if (initialRaw !== undefined) {
    store.set('test.rules', initialRaw);
  }
  const storageListeners = new Set<(ev: { key: string | null; value: string | null }) => void>();
  const revokeListeners = new Set<(ev: DesktopLeaseRevokedEvent) => void>();
  let intervalCb: (() => void) | null = null;
  let clearedCount = 0;

  let leaseSeq = 0;
  let activeLease: DesktopLease | null = null;
  let nextRequestResult: DesktopLeaseRequestResult | null = null;
  let nextApplyStatus: KeyMappingStatus | null = null;
  let nextApplyError: Error | null = null;
  const leaseSupported = opts?.leaseSupported ?? true;
  const mappingSupported = opts?.mappingSupported ?? true;
  let currentStatus: KeyMappingStatus = {
    supported: mappingSupported,
    status: mappingSupported ? 'inactive' : 'unsupported',
    ruleCount: 0,
    activeLeaseId: null,
  };

  const requestCalls: Array<{ summary: string; details?: readonly string[]; scopeDigest?: string }> = [];
  const applyCalls: KeyMappingApplyRequest[] = [];
  const revokeCalls: Array<string | undefined> = [];
  let deactivateCalls = 0;

  const storage: StorageLike = {
    async getItem(key) {
      if (opts?.loadDelayMs) {
        await new Promise((r) => setTimeout(r, opts.loadDelayMs));
      }
      return store.get(key) ?? null;
    },
    async setItem(key, value) {
      store.set(key, value);
    },
    on(_event, listener) {
      storageListeners.add(listener);
      return () => {
        storageListeners.delete(listener);
      };
    },
  };

  const leases: DesktopLeasesApi = {
    async request(input) {
      requestCalls.push({
        summary: input.summary,
        details: input.details,
        scopeDigest: input.scopeDigest,
      });
      if (nextRequestResult) {
        const res = nextRequestResult;
        nextRequestResult = null;
        if (res.status === 'granted') activeLease = res.lease;
        return res;
      }
      leaseSeq += 1;
      const lease: DesktopLease = {
        leaseId: 'lease-' + String(leaseSeq),
        capability: 'keyMapping',
        summary: input.summary,
        details: input.details ?? [],
        scopeDigest: input.scopeDigest ?? null,
        grantedAtMs: Date.now(),
      };
      activeLease = lease;
      return { status: 'granted', lease };
    },
    async revoke(leaseId) {
      revokeCalls.push(leaseId);
      const had = activeLease !== null;
      activeLease = null;
      return { revoked: had };
    },
    async status() {
      return {
        supported: leaseSupported,
        declared: true,
        active: leaseSupported && activeLease !== null,
        leaseId: leaseSupported ? (activeLease?.leaseId ?? null) : null,
        summary: leaseSupported ? (activeLease?.summary ?? null) : null,
        scopeDigest: leaseSupported ? (activeLease?.scopeDigest ?? null) : null,
        grantedAtMs: leaseSupported ? (activeLease?.grantedAtMs ?? null) : null,
      };
    },
    onRevoked(listener) {
      revokeListeners.add(listener);
      return () => {
        revokeListeners.delete(listener);
      };
    },
  };

  const keyMapping: KeyMappingApi = {
    async apply(req) {
      applyCalls.push(req);
      if (nextApplyError) {
        const err = nextApplyError;
        nextApplyError = null;
        throw err;
      }
      const total =
        (req.rules?.length ?? 0) +
        (req.modifierRemaps?.length ?? 0) +
        (req.tapHoldRules?.length ?? 0);
      if (nextApplyStatus) {
        currentStatus = nextApplyStatus;
        nextApplyStatus = null;
        return currentStatus;
      }
      currentStatus = {
        supported: true,
        status: 'active',
        ruleCount: total,
        activeLeaseId: req.leaseId,
      };
      return currentStatus;
    },
    async status() {
      return currentStatus;
    },
    async deactivate() {
      deactivateCalls += 1;
      currentStatus = {
        supported: true,
        status: 'inactive',
        ruleCount: 0,
        activeLeaseId: null,
      };
      return currentStatus;
    },
  };

  const emitRevoked = (reason: DesktopLeaseRevokeReason) => {
    const id = activeLease?.leaseId ?? 'lease-unknown';
    activeLease = null;
    currentStatus = {
      supported: true,
      status:
        reason === 'permissionRevoked'
          ? 'permissionRequired'
          : reason === 'unavailable'
            ? 'unavailable'
            : 'inactive',
      ruleCount: 0,
      activeLeaseId: null,
    };
    for (const listener of [...revokeListeners]) {
      listener({ leaseId: id, capability: 'keyMapping', reason });
    }
  };

  const controller = createKeyboardController({
    platform: opts?.platform,
    leases: opts?.omitDesktopApis ? undefined : leases,
    keyMapping: opts?.omitDesktopApis ? undefined : keyMapping,
    storage,
    storageKey: 'test.rules',
    formatSummary: (count) => 'Remap ' + String(count) + ' shortcuts',
    formatMoreRules: (n) => '+' + String(n) + ' more',
    setIntervalFn: (fn) => {
      intervalCb = fn;
      return 1;
    },
    clearIntervalFn: () => {
      intervalCb = null;
      clearedCount += 1;
    },
  });

  return {
    controller,
    store,
    requestCalls,
    applyCalls,
    revokeCalls,
    getDeactivateCalls: () => deactivateCalls,
    getStorageListenerCount: () => storageListeners.size,
    getRevokeListenerCount: () => revokeListeners.size,
    getClearedCount: () => clearedCount,
    tickPoll: () => intervalCb?.(),
    setNextRequestResult: (r: DesktopLeaseRequestResult) => {
      nextRequestResult = r;
    },
    setNextApplyStatus: (s: KeyMappingStatus) => {
      nextApplyStatus = s;
    },
    setCurrentStatus: (s: KeyMappingStatus) => {
      currentStatus = s;
    },
    setNextApplyError: (err: Error) => {
      nextApplyError = err;
    },
    setActiveLease: (lease: DesktopLease | null) => {
      activeLease = lease;
    },
    emitRevoked,
  };
}

test('full lifecycle: add rule -> request lease -> apply -> scope change requires re-approval -> disable', async () => {
  const m = createMocks();
  m.controller.start();
  await m.controller.addRule({ fromKey: 0x26, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0 });

  const ok = await m.controller.enableOrReapply();
  assert.equal(ok, true);
  assert.equal(m.requestCalls.length, 1);
  assert.equal(m.applyCalls.length, 1);
  // Pure v1 chord rules send only { leaseId, rules } for v1 host compatibility
  assert.equal('modifierRemaps' in m.applyCalls[0]!, false);
  assert.equal('tapHoldRules' in m.applyCalls[0]!, false);
  assert.ok(m.requestCalls[0]!.scopeDigest!.startsWith('km-v1-'));
  assert.equal(m.controller.getState().mappingStatus.status, 'active');
  assert.equal(m.controller.getState().needsReapply, false);

  const firstDigest = m.requestCalls[0]!.scopeDigest;
  await m.controller.addRule({ fromKey: 0x28, fromModifiers: MOD_CONTROL, toKey: 0x7e, toModifiers: 0 });
  assert.equal(m.controller.getState().needsReapply, true);

  const ok2 = await m.controller.enableOrReapply();
  assert.equal(ok2, true);
  assert.equal(m.requestCalls.length, 2);
  assert.notEqual(m.requestCalls[1]!.scopeDigest, firstDigest);
  assert.equal(m.controller.getState().needsReapply, false);

  await m.controller.disable();
  assert.equal(m.getDeactivateCalls(), 1);
  assert.equal(m.revokeCalls.length, 1);
  assert.equal(m.controller.getState().mappingStatus.status, 'inactive');

  m.controller.dispose();
  assert.equal(m.getStorageListenerCount(), 0);
  assert.equal(m.getRevokeListenerCount(), 0);
});

test('v2 payload sends tapHoldRules, modifierRemaps, chord rules, and normalized app conditions cleanly', async () => {
  const m = createMocks();
  m.controller.start();
  await m.controller.addRule({
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeldKeys: [KEY_LEFT_CONTROL],
    aloneTimeoutMs: 250,
    frontmostApplicationUnless: ['com.apple.dt.Xcode'],
  });
  await m.controller.addRule({
    kind: 'modifier',
    fromKey: KEY_RIGHT_COMMAND,
    toKey: KEY_RIGHT_OPTION,
    frontmostApplicationIf: ['com.apple.Terminal', 'com.googlecode.iterm2'],
  });
  await m.controller.addRule({
    kind: 'chord',
    fromKey: 0x26,
    fromModifiers: MOD_CONTROL,
    toKey: 0x7d,
    toModifiers: 0,
  });

  const ok = await m.controller.enableOrReapply();
  assert.equal(ok, true);
  assert.equal(m.applyCalls.length, 1);
  const sent = m.applyCalls[0]!;
  assert.ok(m.requestCalls[0]!.scopeDigest!.startsWith('km-v2-'));
  assert.deepEqual(sent.tapHoldRules, [
    {
      fromKey: 57,
      toIfAlone: { key: 53 },
      toWhileHeldKeys: [59],
      aloneTimeoutMs: 250,
      frontmostApplicationUnless: ['com.apple.dt.xcode'],
    },
  ]);
  assert.deepEqual(sent.modifierRemaps, [
    {
      fromKey: 54,
      toKey: 61,
      frontmostApplicationIf: ['com.apple.terminal', 'com.googlecode.iterm2'],
    },
  ]);
  assert.deepEqual(sent.rules, [
    {
      fromKey: 0x26,
      fromModifiers: MOD_CONTROL,
      toKey: 0x7d,
      toModifiers: 0,
    },
  ]);

  // Updating app condition on a rule changes scopeDigest -> flags needsReapply
  const tapHoldId = m.controller.getState().rules[0]!.id;
  const upd = await m.controller.updateRule(tapHoldId, {
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeld: MOD_HYPER,
    aloneTimeoutMs: 250,
    frontmostApplicationUnless: ['com.apple.dt.Xcode', 'com.microsoft.VSCode'],
  });
  assert.equal(upd.ok, true);
  assert.equal(m.controller.getState().needsReapply, true);

  m.controller.dispose();
});

test('togglePreset switches seamlessly between mutually exclusive CapsLock presets and toggles off cleanly', async () => {
  const m = createMocks();
  m.controller.start();

  const escCtrl = KEY_PRESETS.find((p) => p.id === 'capslock-esc-ctrl')!;
  const escHyper = KEY_PRESETS.find((p) => p.id === 'capslock-esc-hyper')!;

  // Turn on CapsLock Esc/Ctrl
  const r1 = await m.controller.togglePreset(escCtrl);
  assert.equal(r1.active, true);
  assert.equal(r1.added, 1);
  assert.equal(isPresetEnabled(escCtrl, m.controller.getState().rules), true);

  // One-click switch to CapsLock Esc/Hyper pauses conflicting Esc/Ctrl rule
  const r2 = await m.controller.togglePreset(escHyper);
  assert.equal(r2.active, true);
  assert.equal(r2.disabledConflicts, 1);
  assert.equal(isPresetEnabled(escHyper, m.controller.getState().rules), true);
  assert.equal(isPresetEnabled(escCtrl, m.controller.getState().rules), false);

  // Turning off Esc/Hyper removes its rule cleanly
  const r3 = await m.controller.togglePreset(escHyper);
  assert.equal(r3.active, false);
  assert.equal(r3.removed, 1);
  assert.equal(isPresetEnabled(escHyper, m.controller.getState().rules), false);

  m.controller.dispose();
});

test('hidMappingUnavailable keeps lease active as degraded running state and recovers via polling', async () => {
  const m = createMocks();
  m.controller.start();
  await m.controller.addRule({
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeldKeys: [KEY_LEFT_CONTROL],
  });

  m.setNextApplyStatus({
    supported: true,
    status: 'hidMappingUnavailable',
    ruleCount: 1,
    activeLeaseId: 'lease-1',
    error: 'no HID keyboard devices found',
  });
  const ok = await m.controller.enableOrReapply();
  assert.equal(ok, true);
  assert.equal(m.controller.getState().leaseActive, true);
  assert.equal(m.controller.getState().mappingStatus.status, 'hidMappingUnavailable');
  assert.equal(m.revokeCalls.length, 0);

  // External keyboard reconnects -> polling observes active
  m.setCurrentStatus({
    supported: true,
    status: 'active',
    ruleCount: 1,
    activeLeaseId: 'lease-1',
  });
  m.tickPoll();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(m.controller.getState().mappingStatus.status, 'active');

  m.controller.dispose();
});

test('loads v0.3.0 (version: 2) persisted storage losslessly and applies without data loss', async () => {
  const v030Storage = JSON.stringify({
    version: 2,
    rules: [
      { id: 'legacy-j', fromKey: 0x26, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0, enabled: true },
    ],
  });
  const m = createMocks(v030Storage);
  m.controller.start();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(m.controller.getState().loaded, true);
  assert.equal(m.controller.getState().rules.length, 1);
  assert.equal(m.controller.getState().rules[0]!.id, 'legacy-j');
  assert.equal(m.controller.getState().rules[0]!.kind, 'chord');

  const ok = await m.controller.enableOrReapply();
  assert.equal(ok, true);
  assert.equal(m.applyCalls.length, 1);
  assert.equal(m.applyCalls[0]!.rules!.length, 1);
  m.controller.dispose();
});

test('secureInput pauses cleanly and auto-resumes via status polling', async () => {
  const m = createMocks();
  m.controller.start();
  await m.controller.addRule({ fromKey: 0x05, fromModifiers: MOD_CONTROL, toKey: 0x35, toModifiers: 0 });

  m.setNextApplyStatus({
    supported: true,
    status: 'secureInput',
    ruleCount: 1,
    activeLeaseId: 'lease-1',
  });
  const ok = await m.controller.enableOrReapply();
  assert.equal(ok, true);
  assert.equal(m.controller.getState().mappingStatus.status, 'secureInput');

  m.setCurrentStatus({
    supported: true,
    status: 'active',
    ruleCount: 1,
    activeLeaseId: 'lease-1',
  });
  m.tickPoll();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(m.controller.getState().mappingStatus.status, 'active');

  m.controller.dispose();
  assert.ok(m.getClearedCount() >= 1);
});

test('handles onRevoked reasons (permissionRevoked, unavailable, userRevoked) and denial reasons', async () => {
  const m = createMocks();
  m.controller.start();
  await m.controller.addRule({ fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: 0x7b, toModifiers: 0 });

  m.setNextRequestResult({ status: 'denied', reason: 'userDenied' });
  assert.equal(await m.controller.enableOrReapply(), false);
  assert.equal(m.controller.getState().lastDenialReason, 'userDenied');

  assert.equal(await m.controller.enableOrReapply(), true);
  m.emitRevoked('permissionRevoked');
  assert.equal(m.controller.getState().leaseActive, false);
  assert.equal(m.controller.getState().lastRevokeReason, 'permissionRevoked');
  assert.equal(m.controller.getState().mappingStatus.status, 'permissionRequired');

  assert.equal(await m.controller.enableOrReapply(), true);
  m.emitRevoked('unavailable');
  assert.equal(m.controller.getState().lastRevokeReason, 'unavailable');
  assert.equal(m.controller.getState().mappingStatus.status, 'unavailable');

  assert.equal(await m.controller.enableOrReapply(), true);
  m.emitRevoked('userRevoked');
  assert.equal(m.controller.getState().lastRevokeReason, 'userRevoked');
  assert.equal(m.controller.getState().mappingStatus.status, 'inactive');

  // invalidRules revokes newly granted orphan lease
  m.setNextApplyStatus({
    supported: true,
    status: 'invalidRules',
    ruleCount: 0,
    activeLeaseId: null,
    error: 'bad rule',
  });
  assert.equal(await m.controller.enableOrReapply(), false);
  assert.equal(m.revokeCalls.length, 1);
  assert.equal(m.controller.getState().leaseActive, false);

  m.controller.dispose();
});

test('removing the last enabled rule while active automatically deactivates and revokes lease', async () => {
  const m = createMocks();
  m.controller.start();
  await m.controller.addRule({ fromKey: 0x05, fromModifiers: MOD_CONTROL, toKey: 0x35, toModifiers: 0 });
  assert.equal(await m.controller.enableOrReapply(), true);

  const id = m.controller.getState().rules[0]!.id;
  await m.controller.removeRule(id);
  assert.equal(m.getDeactivateCalls(), 1);
  assert.equal(m.revokeCalls.length, 1);
  assert.equal(m.controller.getState().leaseActive, false);
  assert.equal(m.controller.getState().mappingStatus.status, 'inactive');

  m.controller.dispose();
});

test('P0-2a: legacy v1 host silently dropping v2 rules triggers deactivate + revoke + hostUpgradeRequired', async () => {
  const m = createMocks();
  m.controller.start();
  await m.controller.addRule({
    kind: 'chord',
    fromKey: 0x26,
    fromModifiers: MOD_CONTROL,
    toKey: 0x7d,
    toModifiers: 0,
  });
  await m.controller.addRule({
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeldKeys: [KEY_LEFT_CONTROL],
  });

  // Legacy #7673 host ignores tapHoldRules and reports only ruleCount: 1
  m.setNextApplyStatus({
    supported: true,
    status: 'active',
    ruleCount: 1,
    activeLeaseId: 'lease-1',
  });
  const ok = await m.controller.enableOrReapply();
  assert.equal(ok, false);
  assert.equal(m.getDeactivateCalls(), 1);
  assert.equal(m.revokeCalls.length, 1);
  assert.equal(m.revokeCalls[0], 'lease-1');
  assert.equal(m.controller.getState().leaseActive, false);
  assert.equal(m.controller.getState().mappingStatus.status, 'inactive');
  assert.equal(m.controller.getState().error, 'hostUpgradeRequired');

  m.controller.dispose();
});

test('P0-2b: legacy v1 host rejecting v2 payload revokes newly granted lease and maps to hostUpgradeRequired', async () => {
  const m = createMocks();
  m.controller.start();
  await m.controller.addRule({
    kind: 'tapHold',
    fromKey: KEY_CAPS_LOCK,
    toIfAlone: { key: KEY_ESCAPE },
    toWhileHeld: MOD_HYPER,
  });

  m.setNextApplyError(new Error("invalid desktopKeyMapping.apply payload: missing field 'rules'"));
  const ok = await m.controller.enableOrReapply();
  assert.equal(ok, false);
  assert.equal(m.revokeCalls.length, 1);
  assert.equal(m.revokeCalls[0], 'lease-1');
  assert.equal(m.controller.getState().leaseActive, false);
  assert.equal(m.controller.getState().leaseId, null);
  assert.equal(m.controller.getState().error, 'hostUpgradeRequired');

  m.controller.dispose();
});

test('P1-3: write before delayed storage load finishes waits and preserves existing v0.3.0 rules', async () => {
  const existingV2 = JSON.stringify({
    version: 2,
    rules: [
      { id: 'old-1', fromKey: 0x05, fromModifiers: MOD_CONTROL, toKey: 0x35, toModifiers: 0, enabled: true },
    ],
  });
  const m = createMocks(existingV2, { loadDelayMs: 25 });
  m.controller.start();
  assert.equal(m.controller.getState().loaded, false);

  // Immediately write while initial storage read is still in flight
  const res = await m.controller.addRule({
    kind: 'modifier',
    fromKey: KEY_RIGHT_COMMAND,
    toKey: KEY_RIGHT_OPTION,
  });
  assert.equal(res.ok, true);
  assert.equal(m.controller.getState().loaded, true);
  assert.equal(m.controller.getState().rules.length, 2);
  assert.equal(m.controller.getState().rules[0]!.id, 'old-1');
  assert.equal(m.controller.getState().rules[1]!.kind, 'modifier');

  m.controller.dispose();
});

test('P1-4: togglePreset atomically rejects MAX_RULES overflow and wakes only one disabled duplicate', async () => {
  // Part A: atomic overflow reject at 62 rules when toggling 4-rule vim-arrows preset
  const existing62: Array<Record<string, unknown>> = [];
  // Include 1 rule conflicting with Ctrl+H so we verify it is NOT paused on atomic rejection
  existing62.push({
    id: 'conflict-h',
    kind: 'chord',
    fromKey: 0x04,
    fromModifiers: MOD_CONTROL,
    toKey: 0x33,
    toModifiers: 0,
    enabled: true,
  });
  for (const key of [0x00, 0x08, 0x09, 0x35]) {
    for (let mods = 0; mods < 16; mods++) {
      if (existing62.length >= MAX_RULES - 2) break;
      existing62.push({
        id: 'fill-' + key + '-' + mods,
        kind: 'chord',
        fromKey: key,
        fromModifiers: mods,
        toKey: 0x00,
        toModifiers: (mods + 1) % 16,
        enabled: true,
      });
    }
  }
  assert.equal(existing62.length, MAX_RULES - 2);
  const m1 = createMocks(JSON.stringify({ version: 3, rules: existing62 }));
  m1.controller.start();
  const vimPreset = KEY_PRESETS.find((p) => p.id === 'vim-arrows')!;
  const overflowRes = await m1.controller.togglePreset(vimPreset);
  assert.equal(overflowRes.error, 'tooMany');
  assert.equal(overflowRes.active, false);
  assert.equal(overflowRes.added, 0);
  assert.equal(overflowRes.disabledConflicts, 0);
  assert.equal(m1.controller.getState().rules.length, MAX_RULES - 2);
  assert.equal(m1.controller.getState().rules[0]!.enabled, true);
  assert.equal(m1.controller.getState().error, 'tooMany');
  m1.controller.dispose();

  // Part B: two identical disabled copies -> togglePreset wakes only the first
  const dupDisabled = JSON.stringify({
    version: 3,
    rules: [
      {
        id: 'caps-copy-1',
        kind: 'tapHold',
        fromKey: KEY_CAPS_LOCK,
        toIfAlone: { key: KEY_ESCAPE },
        toWhileHeldKeys: [KEY_LEFT_CONTROL],
        aloneTimeoutMs: 250,
        enabled: false,
      },
      {
        id: 'caps-copy-2',
        kind: 'tapHold',
        fromKey: KEY_CAPS_LOCK,
        toIfAlone: { key: KEY_ESCAPE },
        toWhileHeldKeys: [KEY_LEFT_CONTROL],
        aloneTimeoutMs: 250,
        enabled: false,
      },
    ],
  });
  const m2 = createMocks(dupDisabled);
  m2.controller.start();
  const escCtrl = KEY_PRESETS.find((p) => p.id === 'capslock-esc-ctrl')!;
  const wakeRes = await m2.controller.togglePreset(escCtrl);
  assert.equal(wakeRes.active, true);
  assert.equal(wakeRes.error, undefined);
  const enabledRules = m2.controller.getState().rules.filter((r) => r.enabled);
  assert.equal(enabledRules.length, 1);
  assert.equal(enabledRules[0]!.id, 'caps-copy-1');
  assert.equal(await m2.controller.enableOrReapply(), true);
  m2.controller.dispose();
});

test('P1-5 & P2-2: compile error stores localizable error code and external lease replacement clears needsReapply', async () => {
  const m = createMocks();
  m.controller.start();

  // Empty active rules -> stores code 'empty', not raw English sentence
  assert.equal(await m.controller.enableOrReapply(), false);
  assert.equal(m.controller.getState().error, 'empty');

  await m.controller.addRule({ fromKey: 0x26, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0 });
  assert.equal(await m.controller.enableOrReapply(), true);

  // Add second rule -> locally flags needsReapply
  await m.controller.addRule({ fromKey: 0x28, fromModifiers: MOD_CONTROL, toKey: 0x7e, toModifiers: 0 });
  assert.equal(m.controller.getState().needsReapply, true);
  const updatedDigest = m.controller.getState().currentScopeDigest!;

  // Another window approves a fresh lease for the updated scopeDigest
  m.setActiveLease({
    leaseId: 'lease-external-99',
    capability: 'keyMapping',
    summary: 'External approval',
    details: [],
    scopeDigest: updatedDigest,
    grantedAtMs: Date.now(),
  });
  m.setCurrentStatus({
    supported: true,
    status: 'active',
    ruleCount: 2,
    activeLeaseId: 'lease-external-99',
  });
  await m.controller.refreshStatus();
  assert.equal(m.controller.getState().leaseId, 'lease-external-99');
  assert.equal(m.controller.getState().appliedScopeDigest, updatedDigest);
  assert.equal(m.controller.getState().needsReapply, false);

  m.controller.dispose();
});

test('Windows lifecycle: modifier + chord apply with Windows keycap details, scope change triggers re-approval, and disable revokes', async () => {
  const m = createMocks(undefined, { platform: 'windows' });
  m.controller.start();
  await m.controller.refreshStatus();

  assert.equal(m.controller.getState().platform, 'windows');
  assert.equal(m.controller.getState().supported, true);
  assert.equal(m.controller.getState().capabilities.supportsTapHold, false);
  assert.equal(m.controller.getState().capabilities.supportsAppConditions, false);

  const escPreset = WINDOWS_KEY_PRESETS.find((p) => p.id === 'capslock-to-esc')!;
  const presetRes = await m.controller.togglePreset(escPreset);
  assert.equal(presetRes.active, true);
  assert.equal(presetRes.added, 1);

  const addChord = await m.controller.addRule({
    kind: 'chord',
    fromKey: 0x04,
    fromModifiers: MOD_CONTROL,
    toKey: KEY_DELETE,
    toModifiers: 0,
  });
  assert.equal(addChord.ok, true);

  const ok1 = await m.controller.enableOrReapply();
  assert.equal(ok1, true);
  assert.equal(m.requestCalls.length, 1);
  assert.deepEqual(m.requestCalls[0]!.details, ['Caps Lock → Escape', 'Ctrl+H → Backspace']);
  assert.equal(m.applyCalls.length, 1);
  assert.deepEqual(m.applyCalls[0]!.modifierRemaps, [{ fromKey: KEY_CAPS_LOCK, toKey: KEY_ESCAPE }]);
  assert.deepEqual(m.applyCalls[0]!.rules, [
    { fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: KEY_DELETE, toModifiers: 0 },
  ]);
  assert.equal(m.applyCalls[0]!.tapHoldRules, undefined);

  const addWinMod = await m.controller.addRule({
    kind: 'modifier',
    fromKey: KEY_RIGHT_COMMAND,
    toKey: KEY_RIGHT_OPTION,
  });
  assert.equal(addWinMod.ok, true);
  assert.equal(m.controller.getState().needsReapply, true);

  const ok2 = await m.controller.enableOrReapply();
  assert.equal(ok2, true);
  assert.equal(m.requestCalls.length, 2);
  assert.notEqual(m.requestCalls[0]!.scopeDigest, m.requestCalls[1]!.scopeDigest);
  assert.equal(m.controller.getState().needsReapply, false);

  await m.controller.disable();
  assert.equal(m.getDeactivateCalls(), 1);
  assert.equal(m.revokeCalls.length, 1);
  assert.equal(m.controller.getState().leaseActive, false);

  m.controller.dispose();
});

test('Windows older host (supported === false) is distinguished cleanly from supported Windows host', async () => {
  const m1 = createMocks(undefined, {
    platform: 'windows',
    leaseSupported: false,
    mappingSupported: true,
  });
  m1.controller.start();
  await m1.controller.refreshStatus();
  assert.equal(m1.controller.getState().platform, 'windows');
  assert.equal(m1.controller.getState().supported, false);
  assert.equal(m1.controller.getState().mappingStatus.status, 'unsupported');
  m1.controller.dispose();

  const m2 = createMocks(undefined, {
    platform: 'windows',
    leaseSupported: true,
    mappingSupported: false,
  });
  m2.controller.start();
  await m2.controller.refreshStatus();
  assert.equal(m2.controller.getState().supported, false);
  assert.equal(m2.controller.getState().mappingStatus.status, 'unsupported');
  m2.controller.dispose();

  const m3 = createMocks(undefined, {
    platform: 'windows',
    omitDesktopApis: true,
  });
  m3.controller.start();
  await m3.controller.refreshStatus();
  assert.equal(m3.controller.getState().supported, false);
  assert.equal(m3.controller.getState().mappingStatus.status, 'unsupported');
  assert.equal(await m3.controller.enableOrReapply(), false);
  assert.equal(m3.controller.getState().lastDenialReason, 'unsupported');
  m3.controller.dispose();
});

test('Windows preserves stored app-filtered, tapHold, and reserved rules without deleting or widening scope', async () => {
  const mixedStorage = JSON.stringify({
    version: 3,
    rules: [
      {
        id: 'mac-scoped',
        kind: 'chord',
        fromKey: 0x26,
        fromModifiers: MOD_CONTROL,
        toKey: 0x7d,
        toModifiers: 0,
        frontmostApplicationIf: ['com.apple.Terminal'],
        enabled: true,
      },
      {
        id: 'mac-taphold',
        kind: 'tapHold',
        fromKey: KEY_CAPS_LOCK,
        toIfAlone: { key: KEY_ESCAPE },
        toWhileHeldKeys: [KEY_LEFT_CONTROL],
        aloneTimeoutMs: 250,
        enabled: true,
      },
      {
        id: 'win-reserved-cad',
        kind: 'chord',
        fromKey: KEY_FORWARD_DELETE,
        fromModifiers: MOD_CONTROL | MOD_OPTION,
        toKey: KEY_ESCAPE,
        toModifiers: 0,
        enabled: true,
      },
      {
        id: 'win-reserved-lock',
        kind: 'chord',
        fromKey: KEY_L,
        fromModifiers: MOD_COMMAND,
        toKey: KEY_ESCAPE,
        toModifiers: 0,
        enabled: true,
      },
      {
        id: 'win-ok',
        kind: 'chord',
        fromKey: 0x05,
        fromModifiers: MOD_CONTROL,
        toKey: KEY_ESCAPE,
        toModifiers: 0,
        enabled: true,
      },
    ],
  });

  const m = createMocks(mixedStorage, { platform: 'windows' });
  m.controller.start();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(m.controller.getState().rules.length, 5);
  assert.deepEqual(m.controller.getState().rules[0]!.frontmostApplicationIf, ['com.apple.terminal']);
  assert.deepEqual(m.controller.getState().incompatibleEnabledRuleIds, [
    'mac-scoped',
    'mac-taphold',
    'win-reserved-cad',
    'win-reserved-lock',
  ]);

  const blocked = await m.controller.enableOrReapply();
  assert.equal(blocked, false);
  assert.equal(m.controller.getState().error, 'windowsAppConditionUnsupported');
  assert.equal(m.requestCalls.length, 0);
  assert.equal(m.applyCalls.length, 0);
  assert.equal(m.controller.getState().rules.length, 5);

  for (const id of ['mac-scoped', 'mac-taphold', 'win-reserved-cad', 'win-reserved-lock']) {
    const toggledOff = await m.controller.toggleRule(id);
    assert.equal(toggledOff.ok, true);
  }
  assert.equal(m.controller.getState().rules.length, 5);
  assert.deepEqual(m.controller.getState().incompatibleEnabledRuleIds, []);

  const retryScoped = await m.controller.toggleRule('mac-scoped');
  assert.equal(retryScoped.ok, false);
  assert.equal(retryScoped.error, 'windowsAppConditionUnsupported');
  const retryTapHold = await m.controller.toggleRule('mac-taphold');
  assert.equal(retryTapHold.ok, false);
  assert.equal(retryTapHold.error, 'windowsTapHoldUnsupported');
  const retryCad = await m.controller.toggleRule('win-reserved-cad');
  assert.equal(retryCad.ok, false);
  assert.equal(retryCad.error, 'windowsReservedCtrlAltDel');
  const retryWinL = await m.controller.toggleRule('win-reserved-lock');
  assert.equal(retryWinL.ok, false);
  assert.equal(retryWinL.error, 'windowsReservedWinL');

  const applied = await m.controller.enableOrReapply();
  assert.equal(applied, true);
  assert.equal(m.applyCalls.length, 1);
  assert.deepEqual(m.applyCalls[0]!.rules, [
    { fromKey: 0x05, fromModifiers: MOD_CONTROL, toKey: KEY_ESCAPE, toModifiers: 0 },
  ]);
  const persisted = JSON.parse(m.store.get('test.rules')!);
  assert.equal(persisted.rules.length, 5);
  assert.deepEqual(persisted.rules[0].frontmostApplicationIf, ['com.apple.terminal']);

  const macPreset = KEY_PRESETS.find((p) => p.id === 'capslock-esc-ctrl')!;
  const presetReject = await m.controller.togglePreset(macPreset);
  assert.equal(presetReject.active, false);
  assert.equal(presetReject.error, 'windowsTapHoldUnsupported');

  const addWinL = await m.controller.addRule({
    kind: 'chord',
    fromKey: KEY_L,
    fromModifiers: MOD_COMMAND,
    toKey: KEY_ESCAPE,
    toModifiers: 0,
  });
  assert.equal(addWinL.ok, false);
  assert.equal(addWinL.error, 'windowsReservedWinL');

  m.controller.dispose();

  const macMock = createMocks(mixedStorage, { platform: 'macos' });
  macMock.controller.start();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(macMock.controller.getState().incompatibleRules.length, 0);
  assert.equal(await macMock.controller.enableOrReapply(), true);
  assert.equal(macMock.applyCalls[0]!.tapHoldRules!.length, 1);
  macMock.controller.dispose();
});
