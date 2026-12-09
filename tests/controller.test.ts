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
  KEY_ESCAPE,
  KEY_LEFT_CONTROL,
  KEY_PRESETS,
  KEY_RIGHT_COMMAND,
  KEY_RIGHT_OPTION,
  MOD_CONTROL,
  MOD_HYPER,
} from '../src/keymap.ts';

function createMocks(initialRaw?: string) {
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
  let currentStatus: KeyMappingStatus = {
    supported: true,
    status: 'inactive',
    ruleCount: 0,
    activeLeaseId: null,
  };

  const requestCalls: Array<{ summary: string; details?: readonly string[]; scopeDigest?: string }> = [];
  const applyCalls: KeyMappingApplyRequest[] = [];
  const revokeCalls: Array<string | undefined> = [];
  let deactivateCalls = 0;

  const storage: StorageLike = {
    async getItem(key) {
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
        supported: true,
        declared: true,
        active: activeLease !== null,
        leaseId: activeLease?.leaseId ?? null,
        summary: activeLease?.summary ?? null,
        scopeDigest: activeLease?.scopeDigest ?? null,
        grantedAtMs: activeLease?.grantedAtMs ?? null,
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
    leases,
    keyMapping,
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
