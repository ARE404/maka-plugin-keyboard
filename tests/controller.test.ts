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
  type KeyMappingStatus,
  type StorageLike,
} from '../src/controller.ts';
import { MOD_CONTROL } from '../src/keymap.ts';

function createMocks() {
  const store = new Map<string, string>();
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
  const applyCalls: Array<{ leaseId: string; ruleCount: number }> = [];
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
        leaseId: `lease-${leaseSeq}`,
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
      applyCalls.push({ leaseId: req.leaseId, ruleCount: req.rules.length });
      if (nextApplyStatus) {
        currentStatus = nextApplyStatus;
        nextApplyStatus = null;
        return currentStatus;
      }
      currentStatus = {
        supported: true,
        status: 'active',
        ruleCount: req.rules.length,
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

  const emitRevoked = (reason: DesktopLeaseRevokeReason, leaseId?: string) => {
    const id = leaseId ?? activeLease?.leaseId ?? 'lease-unknown';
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
    formatSummary: (count) => `Remap ${count} shortcuts`,
    formatMoreRules: (n) => `+${n} more`,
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
  assert.equal(m.controller.getState().mappingStatus.status, 'active');
  assert.equal(m.controller.getState().needsReapply, false);

  const firstDigest = m.requestCalls[0]!.scopeDigest;
  assert.ok(firstDigest);

  // Adding another enabled rule changes scopeDigest -> flags needsReapply
  await m.controller.addRule({ fromKey: 0x28, fromModifiers: MOD_CONTROL, toKey: 0x7e, toModifiers: 0 });
  assert.equal(m.controller.getState().needsReapply, true);

  // Re-applying requests a NEW lease with the updated scopeDigest
  const ok2 = await m.controller.enableOrReapply();
  assert.equal(ok2, true);
  assert.equal(m.requestCalls.length, 2);
  assert.notEqual(m.requestCalls[1]!.scopeDigest, firstDigest);
  assert.equal(m.controller.getState().needsReapply, false);

  // Disabling calls deactivate + revoke
  await m.controller.disable();
  assert.equal(m.getDeactivateCalls(), 1);
  assert.equal(m.revokeCalls.length, 1);
  assert.equal(m.controller.getState().mappingStatus.status, 'inactive');

  m.controller.dispose();
  assert.equal(m.getStorageListenerCount(), 0);
  assert.equal(m.getRevokeListenerCount(), 0);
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

  // Simulate Secure Input clearing -> next poll sees active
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

  // Denied by user
  m.setNextRequestResult({ status: 'denied', reason: 'userDenied' });
  assert.equal(await m.controller.enableOrReapply(), false);
  assert.equal(m.controller.getState().lastDenialReason, 'userDenied');

  // Granted then revoked due to permissionRevoked
  assert.equal(await m.controller.enableOrReapply(), true);
  m.emitRevoked('permissionRevoked');
  assert.equal(m.controller.getState().leaseActive, false);
  assert.equal(m.controller.getState().lastRevokeReason, 'permissionRevoked');
  assert.equal(m.controller.getState().mappingStatus.status, 'permissionRequired');

  // Granted then revoked due to unavailable
  assert.equal(await m.controller.enableOrReapply(), true);
  m.emitRevoked('unavailable');
  assert.equal(m.controller.getState().lastRevokeReason, 'unavailable');
  assert.equal(m.controller.getState().mappingStatus.status, 'unavailable');

  // Granted then revoked by user in Maka settings
  assert.equal(await m.controller.enableOrReapply(), true);
  m.emitRevoked('userRevoked');
  assert.equal(m.controller.getState().lastRevokeReason, 'userRevoked');
  assert.equal(m.controller.getState().mappingStatus.status, 'inactive');

  m.controller.dispose();
});

test('removing the last enabled rule while active automatically deactivates and revokes lease', async () => {
  const m = createMocks();
  m.controller.start();
  await m.controller.addRule({ fromKey: 0x26, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0 });
  assert.equal(await m.controller.enableOrReapply(), true);

  const ruleId = m.controller.getState().rules[0]!.id;
  await m.controller.removeRule(ruleId);
  assert.equal(m.getDeactivateCalls(), 1);
  assert.equal(m.revokeCalls.length, 1);
  assert.equal(m.controller.getState().mappingStatus.status, 'inactive');
  m.controller.dispose();
});
