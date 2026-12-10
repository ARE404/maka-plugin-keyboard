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
  checkRulePlatformCompatibility,
  compileActiveRules,
  computeScopeDigest,
  generateRuleId,
  getPlatformCapabilities,
  isPresetEnabled,
  MAX_RULES,
  normalizeRuleInput,
  parseStoredState,
  ruleCanonicalKey,
  rulesConflict,
  validateSingleRule,
  type KeyMappingModifierRemap,
  type KeyMappingPlatform,
  type KeyMappingRule,
  type KeyMappingTapHoldRule,
  type KeyPreset,
  type PlatformCapabilities,
  type RuleInput,
  type RulePlatformIssueCode,
  type StoredRule,
  type StoredState,
} from './keymap.ts';

// Exact mirrors of packages/plugin-sdk/src/workbench.ts (Apache Maka PR #7673 & PR #7724)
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
  | 'hidMappingUnavailable'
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

export interface KeyMappingApplyRequest {
  readonly leaseId: string;
  readonly rules?: readonly KeyMappingRule[];
  readonly modifierRemaps?: readonly KeyMappingModifierRemap[];
  readonly tapHoldRules?: readonly KeyMappingTapHoldRule[];
}

export interface KeyMappingApi {
  apply(request: KeyMappingApplyRequest): Promise<KeyMappingStatus>;
  status(): Promise<KeyMappingStatus>;
  deactivate(): Promise<KeyMappingStatus>;
}

export interface StorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  on?(event: 'change', listener: (ev: { key: string | null; value: string | null }) => void): () => void;
}

export interface IncompatibleRuleEntry {
  readonly id: string;
  readonly issues: readonly RulePlatformIssueCode[];
}

export interface ControllerState {
  readonly platform: KeyMappingPlatform;
  readonly capabilities: PlatformCapabilities;
  readonly loaded: boolean;
  readonly supported: boolean;
  readonly declared: boolean;
  readonly busy: boolean;
  readonly rules: readonly StoredRule[];
  readonly incompatibleRules: readonly IncompatibleRuleEntry[];
  readonly incompatibleEnabledRuleIds: readonly string[];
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
  readonly platform?: string;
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

export interface PresetToggleResult {
  readonly active: boolean;
  readonly added: number;
  readonly removed: number;
  readonly disabledConflicts: number;
  readonly error?: string;
}

export function isRunningMappingStatus(status: KeyMappingStatusCode): boolean {
  return status === 'active' || status === 'secureInput' || status === 'hidMappingUnavailable';
}

function isV2HostIncompatibleError(reason: unknown): boolean {
  const msg = (reason instanceof Error ? reason.message : String(reason)).toLowerCase();
  return (
    msg.includes('missing field') ||
    msg.includes('unknown field') ||
    msg.includes('invalid desktopkeymapping.apply payload')
  );
}

export function createKeyboardController(options: ControllerOptions) {
  const capabilities = getPlatformCapabilities(options.platform ?? 'macos');
  const hasDesktopApis =
    capabilities.supportsKeyMapping && Boolean(options.leases && options.keyMapping);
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
  let loadPromise: Promise<void> | null = null;
  let rulesRevision = 0;

  const listeners = new Set<(state: ControllerState) => void>();

  let state: ControllerState = {
    platform: capabilities.platform,
    capabilities,
    loaded: false,
    supported: hasDesktopApis,
    declared: hasDesktopApis,
    busy: false,
    rules: [],
    incompatibleRules: [],
    incompatibleEnabledRuleIds: [],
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
    const isRunning = isRunningMappingStatus(next.mappingStatus.status);
    const needsReapply = Boolean(
      (next.leaseActive || isRunning) &&
        currentScopeDigest !== null &&
        next.appliedScopeDigest !== null &&
        currentScopeDigest !== next.appliedScopeDigest,
    );
    const incompatibleRules: IncompatibleRuleEntry[] = [];
    const incompatibleEnabledRuleIds: string[] = [];
    for (const rule of next.rules) {
      const compat = checkRulePlatformCompatibility(rule, capabilities.platform);
      if (!compat.compatible) {
        incompatibleRules.push({ id: rule.id, issues: compat.issues });
        if (rule.enabled) {
          incompatibleEnabledRuleIds.push(rule.id);
        }
      }
    }
    return {
      ...next,
      currentScopeDigest,
      needsReapply,
      incompatibleRules,
      incompatibleEnabledRuleIds,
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
    const shouldPoll = !disposed && hasDesktopApis && isRunningMappingStatus(state.mappingStatus.status);
    if (shouldPoll && pollHandle === null) {
      pollHandle = setIntervalFn(() => {
        void refreshStatus();
      }, pollIntervalMs);
    } else if (!shouldPoll && pollHandle !== null) {
      stopPolling();
    }
  }

  async function persistRules(rules: StoredRule[]): Promise<void> {
    const payload: StoredState = { version: 3, rules };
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

  async function ensureLoaded(): Promise<void> {
    if (state.loaded || disposed) return;
    if (!loadPromise) {
      loadPromise = loadRulesFromStorage().finally(() => {
        loadPromise = null;
      });
    }
    await loadPromise;
  }

  async function refreshStatus(): Promise<KeyMappingStatus> {
    if (disposed) return state.mappingStatus;
    if (!capabilities.supportsKeyMapping || !options.leases || !options.keyMapping) {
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
      const supported = Boolean(
        capabilities.supportsKeyMapping && leaseStatus.supported && mappingStatus.supported,
      );
      const effectiveStatus: KeyMappingStatus = supported
        ? mappingStatus
        : {
            ...mappingStatus,
            supported: false,
            status: 'unsupported',
          };
      const isRunning = supported && isRunningMappingStatus(effectiveStatus.status);
      const leaseChanged =
        leaseStatus.leaseId !== null && leaseStatus.leaseId !== state.leaseId;
      update({
        supported,
        declared: leaseStatus.declared,
        leaseActive: supported && leaseStatus.active,
        leaseId: supported ? leaseStatus.leaseId : null,
        leaseScopeDigest: supported ? leaseStatus.scopeDigest : null,
        appliedScopeDigest: isRunning
          ? (leaseChanged
              ? leaseStatus.scopeDigest
              : (state.appliedScopeDigest ?? leaseStatus.scopeDigest))
          : null,
        mappingStatus: effectiveStatus,
      });
      return effectiveStatus;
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
    void ensureLoaded();
    void refreshStatus();
  }

  async function enableOrReapply(): Promise<boolean> {
    await ensureLoaded();
    if (disposed || state.busy) return false;
    if (!capabilities.supportsKeyMapping || !options.leases || !options.keyMapping) {
      update({
        supported: false,
        lastDenialReason: 'unsupported',
        mappingStatus: UNSUPPORTED_STATUS,
      });
      return false;
    }

    const enabledRules = state.rules.filter((r) => r.enabled);
    const compiled = compileActiveRules(enabledRules, capabilities.platform);
    if (!compiled.ok) {
      update({ error: compiled.code });
      return false;
    }

    const requestPayload = buildLeaseRequest(enabledRules, {
      summaryText: options.formatSummary(compiled.totalCount),
      formatMoreRules: options.formatMoreRules,
      platform: capabilities.platform,
    });

    update({ busy: true, error: '', lastDenialReason: null, lastRevokeReason: null });
    let leaseId: string | null = null;
    let leaseScopeDigest: string | null = null;
    let acquiredNewLease = false;
    try {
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
        acquiredNewLease = true;
      }

      const applyRequest: KeyMappingApplyRequest = {
        leaseId,
        ...(compiled.rules.length > 0 ? { rules: compiled.rules } : {}),
        ...(compiled.modifierRemaps.length > 0 ? { modifierRemaps: compiled.modifierRemaps } : {}),
        ...(compiled.tapHoldRules.length > 0 ? { tapHoldRules: compiled.tapHoldRules } : {}),
      };

      const applied = await options.keyMapping.apply(applyRequest);
      if (disposed) return false;

      if (isRunningMappingStatus(applied.status)) {
        // Detect legacy #7673 v1 hosts that silently drop modifierRemaps / tapHoldRules.
        if (applied.ruleCount < compiled.totalCount) {
          await options.keyMapping.deactivate().catch(() => undefined);
          await options.leases.revoke(leaseId).catch(() => undefined);
          if (disposed) return false;
          update({
            busy: false,
            supported: applied.supported,
            leaseActive: false,
            leaseId: null,
            leaseScopeDigest: null,
            appliedScopeDigest: null,
            mappingStatus: INACTIVE_STATUS,
            error: 'hostUpgradeRequired',
          });
          return false;
        }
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

      if (applied.status === 'invalidRules' || acquiredNewLease) {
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
      if (acquiredNewLease && leaseId) {
        await options.leases.revoke(leaseId).catch(() => undefined);
      }
      if (disposed) return false;
      const errorCode = isV2HostIncompatibleError(reason)
        ? 'hostUpgradeRequired'
        : reason instanceof Error
          ? reason.message
          : String(reason);
      update({
        busy: false,
        ...(acquiredNewLease
          ? {
              leaseActive: false,
              leaseId: null,
              leaseScopeDigest: null,
              appliedScopeDigest: null,
            }
          : {}),
        error: errorCode,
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
    const isRunning = state.leaseActive || isRunningMappingStatus(state.mappingStatus.status);
    if (enabledCount === 0 && isRunning) {
      await disable();
    }
  }

  async function addRule(input: RuleInput, enabled = true): Promise<{ ok: boolean; error?: string }> {
    await ensureLoaded();
    if (disposed) return { ok: false, error: 'disposed' };
    if (state.rules.length >= MAX_RULES) {
      update({ error: 'tooMany' });
      return { ok: false, error: 'tooMany' };
    }
    const spec = normalizeRuleInput(input);
    const existingForCheck = enabled ? state.rules.filter((r) => r.enabled) : [];
    const validation = validateSingleRule(spec, existingForCheck, capabilities.platform);
    if (!validation.ok) {
      update({ error: validation.code });
      return { ok: false, error: validation.code };
    }
    const created: StoredRule = {
      ...spec,
      id: generateRuleId(),
      enabled,
    };
    await commitRules([...state.rules, created]);
    return { ok: true };
  }

  async function updateRule(id: string, input: RuleInput): Promise<{ ok: boolean; error?: string }> {
    await ensureLoaded();
    if (disposed) return { ok: false, error: 'disposed' };
    const existing = state.rules.find((r) => r.id === id);
    if (!existing) return { ok: false, error: 'notFound' };
    const spec = normalizeRuleInput(input);
    const peers = existing.enabled ? state.rules.filter((r) => r.id !== id && r.enabled) : [];
    const validation = validateSingleRule(spec, peers, capabilities.platform);
    if (!validation.ok) {
      update({ error: validation.code });
      return { ok: false, error: validation.code };
    }
    const nextRules = state.rules.map((item) =>
      item.id === id ? { ...spec, id: item.id, enabled: item.enabled } : item,
    );
    await commitRules(nextRules);
    return { ok: true };
  }

  async function toggleRule(id: string): Promise<{ ok: boolean; error?: string }> {
    await ensureLoaded();
    if (disposed) return { ok: false, error: 'disposed' };
    const target = state.rules.find((r) => r.id === id);
    if (!target) return { ok: false, error: 'notFound' };
    const nextEnabled = !target.enabled;
    if (nextEnabled) {
      const activePeers = state.rules.filter((r) => r.id !== id && r.enabled);
      const validation = validateSingleRule(target, activePeers, capabilities.platform);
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
    await ensureLoaded();
    if (disposed) return;
    const nextRules = state.rules.filter((item) => item.id !== id);
    if (nextRules.length === state.rules.length) return;
    await commitRules(nextRules);
  }

  async function applyPreset(rules: readonly RuleInput[]): Promise<PresetApplyResult> {
    await ensureLoaded();
    if (disposed) return { added: 0, skipped: rules.length };
    const activePeers: StoredRule[] = state.rules.filter((r) => r.enabled);
    const nextRules: StoredRule[] = [...state.rules];
    let added = 0;
    let skipped = 0;
    for (const input of rules) {
      if (nextRules.length >= MAX_RULES) {
        skipped += 1;
        continue;
      }
      const spec = normalizeRuleInput(input);
      const validation = validateSingleRule(spec, activePeers, capabilities.platform);
      if (!validation.ok) {
        skipped += 1;
        continue;
      }
      const created: StoredRule = {
        ...spec,
        id: generateRuleId(),
        enabled: true,
      };
      activePeers.push(created);
      nextRules.push(created);
      added += 1;
    }
    if (added > 0) {
      await commitRules(nextRules);
    }
    return { added, skipped };
  }

  /**
   * One-click atomic toggle for a quick preset:
   * - If currently enabled: removes exact preset-matching rules cleanly.
   * - If currently off: wakes at most one existing disabled match per preset rule,
   *   checks MAX_RULES before mutating anything (atomic reject on overflow),
   *   disables conflicting enabled rules, and adds missing rules.
   */
  async function togglePreset(preset: KeyPreset): Promise<PresetToggleResult> {
    await ensureLoaded();
    if (disposed) {
      return { active: false, added: 0, removed: 0, disabledConflicts: 0 };
    }
    const presetKeys = new Set(preset.rules.map((r) => ruleCanonicalKey(r)));
    if (isPresetEnabled(preset, state.rules)) {
      const nextRules = state.rules.filter((r) => !presetKeys.has(ruleCanonicalKey(r)));
      const removed = state.rules.length - nextRules.length;
      if (removed > 0) {
        await commitRules(nextRules);
      }
      return { active: false, added: 0, removed, disabledConflicts: 0 };
    }

    for (const spec of preset.rules) {
      const compat = checkRulePlatformCompatibility(spec, capabilities.platform);
      if (!compat.compatible) {
        const code = compat.issues[0]!;
        update({ error: code });
        return {
          active: false,
          added: 0,
          removed: 0,
          disabledConflicts: 0,
          error: code,
        };
      }
    }

    // Pick at most one existing stored rule (prefer already enabled) per preset canonical key.
    const selectedExistingIds = new Set<string>();
    const satisfiedKeys = new Set<string>();
    for (const spec of preset.rules) {
      const key = ruleCanonicalKey(spec);
      if (satisfiedKeys.has(key)) continue;
      const enabledMatch = state.rules.find((r) => r.enabled && ruleCanonicalKey(r) === key);
      const anyMatch = enabledMatch ?? state.rules.find((r) => ruleCanonicalKey(r) === key);
      if (anyMatch) {
        selectedExistingIds.add(anyMatch.id);
        satisfiedKeys.add(key);
      }
    }

    const rulesToAdd = preset.rules.filter((spec) => !satisfiedKeys.has(ruleCanonicalKey(spec)));
    if (state.rules.length + rulesToAdd.length > MAX_RULES) {
      update({ error: 'tooMany' });
      return {
        active: false,
        added: 0,
        removed: 0,
        disabledConflicts: 0,
        error: 'tooMany',
      };
    }

    let disabledConflicts = 0;
    const nextRules: StoredRule[] = state.rules.map((existing) => {
      if (selectedExistingIds.has(existing.id)) {
        return existing.enabled ? existing : { ...existing, enabled: true };
      }
      if (existing.enabled && preset.rules.some((pr) => rulesConflict(existing, pr))) {
        disabledConflicts += 1;
        return { ...existing, enabled: false };
      }
      return existing;
    });

    let added = 0;
    for (const spec of rulesToAdd) {
      const activePeers = nextRules.filter((r) => r.enabled);
      if (!validateSingleRule(spec, activePeers, capabilities.platform).ok) continue;
      nextRules.push({
        ...spec,
        id: generateRuleId(),
        enabled: true,
      });
      added += 1;
    }

    await commitRules(nextRules);
    return {
      active: isPresetEnabled(preset, nextRules),
      added,
      removed: 0,
      disabledConflicts,
    };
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
    ensureLoaded,
    refreshStatus,
    enableOrReapply,
    disable,
    addRule,
    updateRule,
    toggleRule,
    removeRule,
    applyPreset,
    togglePreset,
    clearNotice,
    flush,
    dispose,
  };
}

export type KeyboardController = ReturnType<typeof createKeyboardController>;
