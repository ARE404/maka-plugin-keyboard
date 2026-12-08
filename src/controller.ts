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

import {
  buildLeaseRequest,
  chordKey,
  compileActiveRules,
  computeScopeDigest,
  generateRuleId,
  MAX_RULES,
  parseStoredState,
  validateSingleRule,
  type KeyMappingRule,
  type StoredRule,
  type StoredState,
} from './keymap.ts';

// Exact mirrors of packages/plugin-sdk/src/workbench.ts (Apache Maka PR #7673)
export type DesktopCapability = 'keyMapping' | 'menuBarItems';

export type DesktopLeaseRevokeReason =
  | 'userRevoked'
  | 'pluginReleased'
  | 'ownerDisposed'
  | 'superseded'
  | 'connectionClosed'
  | 'shellShutdown'
  | 'permissionRevoked'
  | 'unavailable';

export type DesktopLeaseDeniedReason =
  | 'undeclared'
  | 'invalidRequest'
  | 'userDenied'
  | 'permissionRequired'
  | 'busy'
  | 'unsupported'
  | 'disposed';

export interface DesktopLease {
  readonly leaseId: string;
  readonly capability: DesktopCapability;
  readonly summary: string;
  readonly details: readonly string[];
  readonly scopeDigest: string | null;
  readonly grantedAtMs: number;
}

export type DesktopLeaseRequestResult =
  | { readonly status: 'granted'; readonly lease: DesktopLease }
  | { readonly status: 'denied'; readonly reason: DesktopLeaseDeniedReason };

export interface DesktopLeaseStatus {
  readonly supported: boolean;
  readonly declared: boolean;
  readonly active: boolean;
  readonly leaseId: string | null;
  readonly summary: string | null;
  readonly scopeDigest: string | null;
  readonly grantedAtMs: number | null;
}

export interface DesktopLeaseRevokedEvent {
  readonly leaseId: string;
  readonly capability: DesktopCapability;
  readonly reason: DesktopLeaseRevokeReason;
}

export interface DesktopLeasesApi {
  request(input: {
    readonly capability: DesktopCapability;
    readonly summary: string;
    readonly details?: readonly string[];
    readonly scopeDigest?: string;
  }): Promise<DesktopLeaseRequestResult>;
  revoke(leaseId?: string): Promise<{ readonly revoked: boolean }>;
  status(capability: DesktopCapability): Promise<DesktopLeaseStatus>;
  onRevoked(listener: (event: DesktopLeaseRevokedEvent) => void): () => void;
}

export type KeyMappingStatusCode =
  | 'inactive'
  | 'active'
  | 'permissionRequired'
  | 'secureInput'
  | 'invalidRules'
  | 'unavailable'
  | 'unsupported';

export interface KeyMappingStatus {
  readonly supported: boolean;
  readonly status: KeyMappingStatusCode;
  readonly ruleCount: number;
  readonly activeLeaseId: string | null;
  readonly error?: string;
}

export interface KeyMappingApi {
  apply(request: {
    readonly leaseId: string;
    readonly rules: readonly KeyMappingRule[];
  }): Promise<KeyMappingStatus>;
  status(): Promise<KeyMappingStatus>;
  deactivate(): Promise<KeyMappingStatus>;
}

export interface StorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  on?(event: 'change', listener: (ev: { key: string | null; value: string | null }) => void): () => void;
}

export interface ControllerState {
  readonly loaded: boolean;
  readonly supported: boolean;
  readonly declared: boolean;
  readonly busy: boolean;
  readonly rules: readonly StoredRule[];
  readonly leaseActive: boolean;
  readonly leaseId: string | null;
  readonly leaseScopeDigest: string | null;
  readonly appliedScopeDigest: string | null;
  readonly currentScopeDigest: string | null;
  readonly needsReapply: boolean;
  readonly mappingStatus: KeyMappingStatus;
  readonly lastRevokeReason: DesktopLeaseRevokeReason | null;
  readonly lastDenialReason: DesktopLeaseDeniedReason | null;
  readonly error: string;
}

export interface ControllerOptions {
  readonly leases?: DesktopLeasesApi;
  readonly keyMapping?: KeyMappingApi;
  readonly storage: StorageLike;
  readonly storageKey: string;
  readonly formatSummary: (count: number) => string;
  readonly formatMoreRules: (remaining: number) => string;
  readonly pollIntervalMs?: number;
  readonly setIntervalFn?: (fn: () => void, ms: number) => unknown;
  readonly clearIntervalFn?: (handle: unknown) => void;
}

const UNSUPPORTED_STATUS: KeyMappingStatus = {
  supported: false,
  status: 'unsupported',
  ruleCount: 0,
  activeLeaseId: null,
};

const INACTIVE_STATUS: KeyMappingStatus = {
  supported: true,
  status: 'inactive',
  ruleCount: 0,
  activeLeaseId: null,
};

export interface PresetApplyResult {
  readonly added: number;
  readonly skipped: number;
}

export function createKeyboardController(options: ControllerOptions) {
  const hasDesktopApis = Boolean(options.leases && options.keyMapping);
  const pollIntervalMs = options.pollIntervalMs ?? 1500;
  const setIntervalFn =
    options.setIntervalFn ?? ((fn: () => void, ms: number) => setInterval(fn, ms));
  const clearIntervalFn =
    options.clearIntervalFn ?? ((handle: unknown) => clearInterval(handle as ReturnType<typeof setInterval>));

  let disposed = false;
  let pollHandle: unknown = null;
  let unsubscribeRevoked: (() => void) | null = null;
  let unsubscribeStorage: (() => void) | null = null;
  let writeChain = Promise.resolve();
  let rulesRevision = 0;

  const listeners = new Set<(state: ControllerState) => void>();

  let state: ControllerState = {
    loaded: false,
    supported: hasDesktopApis,
    declared: hasDesktopApis,
    busy: false,
    rules: [],
    leaseActive: false,
    leaseId: null,
    leaseScopeDigest: null,
    appliedScopeDigest: null,
    currentScopeDigest: null,
    needsReapply: false,
    mappingStatus: hasDesktopApis ? INACTIVE_STATUS : UNSUPPORTED_STATUS,
    lastRevokeReason: null,
    lastDenialReason: null,
    error: '',
  };

  function recomputeDerived(next: ControllerState): ControllerState {
    const activeRules = next.rules.filter((r) => r.enabled);
    const currentScopeDigest = activeRules.length > 0 ? computeScopeDigest(activeRules) : null;
    const isRunning =
      next.mappingStatus.status === 'active' || next.mappingStatus.status === 'secureInput';
    const needsReapply = Boolean(
      (next.leaseActive || isRunning) &&
        currentScopeDigest !== null &&
        next.appliedScopeDigest !== null &&
        currentScopeDigest !== next.appliedScopeDigest,
    );
    return {
      ...next,
      currentScopeDigest,
      needsReapply,
    };
  }

  function update(patch: Partial<ControllerState>) {
    if (disposed) return;
    state = recomputeDerived({ ...state, ...patch });
    syncPolling();
    for (const listener of listeners) {
      try {
        listener(state);
      } catch {
        // Isolate subscriber errors so controller state remains intact.
      }
    }
  }

  function stopPolling() {
    if (pollHandle !== null) {
      clearIntervalFn(pollHandle);
      pollHandle = null;
    }
  }

  function syncPolling() {
    const shouldPoll =
      !disposed &&
      hasDesktopApis &&
      (state.mappingStatus.status === 'active' || state.mappingStatus.status === 'secureInput');
    if (shouldPoll && pollHandle === null) {
      pollHandle = setIntervalFn(() => {
        void refreshStatus();
      }, pollIntervalMs);
    } else if (!shouldPoll && pollHandle !== null) {
      stopPolling();
    }
  }

  async function persistRules(rules: StoredRule[]): Promise<void> {
    const payload: StoredState = { version: 2, rules };
    const op = writeChain.then(() => options.storage.setItem(options.storageKey, JSON.stringify(payload)));
    writeChain = op.catch(() => {});
    await op;
  }

  async function loadRulesFromStorage(): Promise<void> {
    const rev = rulesRevision;
    try {
      const raw = await options.storage.getItem(options.storageKey);
      if (disposed || rev !== rulesRevision) return;
      const parsed = parseStoredState(raw);
      update({ loaded: true, rules: parsed.rules });
    } catch (reason) {
      if (disposed || rev !== rulesRevision) return;
      update({
        loaded: true,
        error: reason instanceof Error ? reason.message : String(reason),
      });
    }
  }

  async function refreshStatus(): Promise<KeyMappingStatus> {
    if (disposed) return state.mappingStatus;
    if (!options.leases || !options.keyMapping) {
      update({
        supported: false,
        declared: false,
        leaseActive: false,
        leaseId: null,
        leaseScopeDigest: null,
        appliedScopeDigest: null,
        mappingStatus: UNSUPPORTED_STATUS,
      });
      return UNSUPPORTED_STATUS;
    }
    try {
      const [leaseStatus, mappingStatus] = await Promise.all([
        options.leases.status('keyMapping'),
        options.keyMapping.status(),
      ]);
      if (disposed) return mappingStatus;
      const supported = Boolean(leaseStatus.supported && mappingStatus.supported);
      const isRunning =
        mappingStatus.status === 'active' || mappingStatus.status === 'secureInput';
      update({
        supported,
        declared: leaseStatus.declared,
        leaseActive: leaseStatus.active,
        leaseId: leaseStatus.leaseId,
        leaseScopeDigest: leaseStatus.scopeDigest,
        appliedScopeDigest: isRunning
          ? (state.appliedScopeDigest ?? leaseStatus.scopeDigest)
          : null,
        mappingStatus,
      });
      return mappingStatus;
    } catch (reason) {
      if (disposed) return state.mappingStatus;
      update({
        error: reason instanceof Error ? reason.message : String(reason),
      });
      return state.mappingStatus;
    }
  }

  function handleRevoked(event: DesktopLeaseRevokedEvent) {
    if (disposed || event.capability !== 'keyMapping') return;
    // Ignore stale revocation events from an already-superseded lease when a newer
    // lease has already replaced it.
    if (state.leaseId && event.leaseId !== state.leaseId && event.reason === 'superseded') {
      return;
    }
    const nextStatus: KeyMappingStatus =
      event.reason === 'permissionRevoked'
        ? { supported: true, status: 'permissionRequired', ruleCount: 0, activeLeaseId: null }
        : event.reason === 'unavailable'
          ? { supported: true, status: 'unavailable', ruleCount: 0, activeLeaseId: null }
          : { supported: state.supported, status: 'inactive', ruleCount: 0, activeLeaseId: null };

    update({
      leaseActive: false,
      leaseId: null,
      leaseScopeDigest: null,
      appliedScopeDigest: null,
      lastRevokeReason: event.reason,
      mappingStatus: nextStatus,
    });
    void refreshStatus();
  }

  function start() {
    if (disposed) return;
    if (options.leases && !unsubscribeRevoked) {
      unsubscribeRevoked = options.leases.onRevoked(handleRevoked);
    }
    if (options.storage.on && !unsubscribeStorage) {
      unsubscribeStorage = options.storage.on('change', (ev) => {
        if (ev.key === options.storageKey || ev.key === null) {
          void loadRulesFromStorage();
        }
      });
    }
    void loadRulesFromStorage();
    void refreshStatus();
  }

  async function enableOrReapply(): Promise<boolean> {
    if (disposed || state.busy) return false;
    if (!options.leases || !options.keyMapping) {
      update({
        supported: false,
        lastDenialReason: 'unsupported',
        mappingStatus: UNSUPPORTED_STATUS,
      });
      return false;
    }

    const enabledRules = state.rules.filter((r) => r.enabled);
    const compiled = compileActiveRules(enabledRules);
    if (!compiled.ok) {
      update({ error: compiled.message });
      return false;
    }

    const requestPayload = buildLeaseRequest(compiled.rules, {
      summaryText: options.formatSummary(compiled.rules.length),
      formatMoreRules: options.formatMoreRules,
    });

    update({ busy: true, error: '', lastDenialReason: null, lastRevokeReason: null });
    try {
      let leaseId: string | null = null;
      let leaseScopeDigest: string | null = null;

      // Reuse active lease ONLY when its scopeDigest matches the exact active rule set.
      // Whenever rules changed, request a fresh lease for the new scopeDigest so the
      // user explicitly approves the updated scope in Maka's native lease dialog.
      if (
        state.leaseActive &&
        state.leaseId &&
        state.leaseScopeDigest === requestPayload.scopeDigest
      ) {
        const liveLease = await options.leases.status('keyMapping');
        if (
          liveLease.active &&
          liveLease.leaseId &&
          liveLease.scopeDigest === requestPayload.scopeDigest
        ) {
          leaseId = liveLease.leaseId;
          leaseScopeDigest = liveLease.scopeDigest;
        }
      }

      if (!leaseId) {
        const leaseResult = await options.leases.request(requestPayload);
        if (disposed) return false;
        if (leaseResult.status !== 'granted') {
          update({
            busy: false,
            lastDenialReason: leaseResult.reason,
            supported: leaseResult.reason === 'unsupported' ? false : state.supported,
            declared: leaseResult.reason === 'undeclared' ? false : state.declared,
          });
          return false;
        }
        leaseId = leaseResult.lease.leaseId;
        leaseScopeDigest = leaseResult.lease.scopeDigest ?? requestPayload.scopeDigest;
      }

      const applied = await options.keyMapping.apply({
        leaseId,
        rules: compiled.rules,
      });
      if (disposed) return false;

      if (applied.status === 'active' || applied.status === 'secureInput') {
        update({
          busy: false,
          supported: applied.supported,
          leaseActive: true,
          leaseId: applied.activeLeaseId ?? leaseId,
          leaseScopeDigest,
          appliedScopeDigest: requestPayload.scopeDigest,
          mappingStatus: applied,
          error: '',
        });
        return true;
      }

      // If rules were rejected by Rust, release the newly granted lease so no orphan lease remains.
      if (applied.status === 'invalidRules') {
        await options.leases.revoke(leaseId).catch(() => undefined);
      }

      update({
        busy: false,
        supported: applied.supported,
        leaseActive: false,
        leaseId: null,
        leaseScopeDigest: null,
        appliedScopeDigest: null,
        mappingStatus: applied,
        error: applied.error ?? '',
      });
      return false;
    } catch (reason) {
      if (disposed) return false;
      update({
        busy: false,
        error: reason instanceof Error ? reason.message : String(reason),
      });
      return false;
    }
  }

  async function disable(): Promise<void> {
    if (disposed || state.busy) return;
    if (!options.leases || !options.keyMapping) {
      update({
        leaseActive: false,
        leaseId: null,
        leaseScopeDigest: null,
        appliedScopeDigest: null,
        mappingStatus: UNSUPPORTED_STATUS,
      });
      return;
    }
    const previousLeaseId = state.leaseId;
    update({ busy: true, error: '', lastDenialReason: null });
    try {
      const deactivated = await options.keyMapping.deactivate();
      if (previousLeaseId) {
        await options.leases.revoke(previousLeaseId).catch(() => undefined);
      } else {
        await options.leases.revoke().catch(() => undefined);
      }
      if (disposed) return;
      update({
        busy: false,
        leaseActive: false,
        leaseId: null,
        leaseScopeDigest: null,
        appliedScopeDigest: null,
        lastRevokeReason: null,
        mappingStatus: deactivated,
      });
    } catch (reason) {
      if (disposed) return;
      update({
        busy: false,
        error: reason instanceof Error ? reason.message : String(reason),
      });
    }
  }

  async function commitRules(nextRules: StoredRule[]): Promise<void> {
    rulesRevision += 1;
    update({ loaded: true, rules: nextRules, error: '' });
    await persistRules(nextRules);
    if (disposed) return;
    const enabledCount = nextRules.filter((r) => r.enabled).length;
    const isRunning =
      state.leaseActive ||
      state.mappingStatus.status === 'active' ||
      state.mappingStatus.status === 'secureInput';
    if (enabledCount === 0 && isRunning) {
      await disable();
    }
  }

  async function addRule(rule: KeyMappingRule, enabled = true): Promise<{ ok: boolean; error?: string }> {
    if (state.rules.length >= MAX_RULES) {
      const msg = `At most ${MAX_RULES} rules are allowed.`;
      update({ error: msg });
      return { ok: false, error: msg };
    }
    const existingForCheck = enabled ? state.rules.filter((r) => r.enabled) : [];
    const validation = validateSingleRule(rule, existingForCheck);
    if (!validation.ok) {
      update({ error: validation.code });
      return { ok: false, error: validation.code };
    }
    const created: StoredRule = {
      id: generateRuleId(),
      fromKey: rule.fromKey,
      fromModifiers: rule.fromModifiers,
      toKey: rule.toKey,
      toModifiers: rule.toModifiers,
      enabled,
    };
    await commitRules([...state.rules, created]);
    return { ok: true };
  }

  async function updateRule(id: string, rule: KeyMappingRule): Promise<{ ok: boolean; error?: string }> {
    const existing = state.rules.find((r) => r.id === id);
    if (!existing) return { ok: false, error: 'notFound' };
    const peers = existing.enabled
      ? state.rules.filter((r) => r.id !== id && r.enabled)
      : [];
    const validation = validateSingleRule(rule, peers);
    if (!validation.ok) {
      update({ error: validation.code });
      return { ok: false, error: validation.code };
    }
    const nextRules = state.rules.map((item) =>
      item.id === id
        ? {
            ...item,
            fromKey: rule.fromKey,
            fromModifiers: rule.fromModifiers,
            toKey: rule.toKey,
            toModifiers: rule.toModifiers,
          }
        : item,
    );
    await commitRules(nextRules);
    return { ok: true };
  }

  async function toggleRule(id: string): Promise<{ ok: boolean; error?: string }> {
    const target = state.rules.find((r) => r.id === id);
    if (!target) return { ok: false, error: 'notFound' };
    const nextEnabled = !target.enabled;
    if (nextEnabled) {
      const activePeers = state.rules.filter((r) => r.id !== id && r.enabled);
      const validation = validateSingleRule(target, activePeers);
      if (!validation.ok) {
        update({ error: validation.code });
        return { ok: false, error: validation.code };
      }
    }
    const nextRules = state.rules.map((item) =>
      item.id === id ? { ...item, enabled: nextEnabled } : item,
    );
    await commitRules(nextRules);
    return { ok: true };
  }

  async function removeRule(id: string): Promise<void> {
    const nextRules = state.rules.filter((item) => item.id !== id);
    if (nextRules.length === state.rules.length) return;
    await commitRules(nextRules);
  }

  async function applyPreset(rules: readonly KeyMappingRule[]): Promise<PresetApplyResult> {
    const existingChords = new Set(
      state.rules.filter((r) => r.enabled).map((r) => chordKey(r.fromKey, r.fromModifiers)),
    );
    const nextRules = [...state.rules];
    let added = 0;
    let skipped = 0;
    for (const rule of rules) {
      if (nextRules.length >= MAX_RULES) {
        skipped += 1;
        continue;
      }
      const ck = chordKey(rule.fromKey, rule.fromModifiers);
      const validation = validateSingleRule(rule);
      if (!validation.ok || existingChords.has(ck)) {
        skipped += 1;
        continue;
      }
      existingChords.add(ck);
      nextRules.push({
        id: generateRuleId(),
        fromKey: rule.fromKey,
        fromModifiers: rule.fromModifiers,
        toKey: rule.toKey,
        toModifiers: rule.toModifiers,
        enabled: true,
      });
      added += 1;
    }
    if (added > 0) {
      await commitRules(nextRules);
    }
    return { added, skipped };
  }

  function clearNotice() {
    update({ error: '', lastRevokeReason: null, lastDenialReason: null });
  }

  function subscribe(listener: (snapshot: ControllerState) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function flush(): Promise<void> {
    return writeChain;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stopPolling();
    unsubscribeRevoked?.();
    unsubscribeRevoked = null;
    unsubscribeStorage?.();
    unsubscribeStorage = null;
    listeners.clear();
  }

  return {
    getState: () => state,
    subscribe,
    start,
    refreshStatus,
    enableOrReapply,
    disable,
    addRule,
    updateRule,
    toggleRule,
    removeRule,
    applyPreset,
    clearNotice,
    flush,
    dispose,
  };
}

export type KeyboardController = ReturnType<typeof createKeyboardController>;
