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
  cleanup,
  platform,
  Scroll,
  signal,
  Storage,
  Text,
  View,
  type JSX,
  type Signal,
} from 'nsh';
import { Button as BaseButton, Input } from 'nsh/base';
import {
  createKeyboardController,
  isRunningMappingStatus,
  type ControllerState,
  type DesktopLeaseDeniedReason,
  type DesktopLeaseRevokeReason,
  type DesktopLeasesApi,
  type KeyboardController,
  type KeyMappingApi,
} from './controller';
import {
  afterKeyword,
  checkRulePlatformCompatibility,
  COMMON_APP_BUNDLES,
  DEFAULT_ALONE_TIMEOUT_MS,
  formatAppConditionSummary,
  formatChord,
  formatRule,
  formatRuleEquation,
  getKeyLabel,
  getKeySpec,
  getModifierOptions,
  getPlatformCapabilities,
  getPresetsForPlatform,
  INDEPENDENT_MODIFIER_KEYS,
  isPresetEnabled,
  isValidBundleId,
  KEY_CAPS_LOCK,
  KEY_ESCAPE,
  KEY_LEFT_COMMAND,
  KEY_LEFT_CONTROL,
  KEY_LEFT_OPTION,
  KEY_LEFT_SHIFT,
  MAX_ALONE_TIMEOUT_MS,
  MAX_APP_CONDITIONS_PER_RULE,
  MAX_RULES,
  MIN_ALONE_TIMEOUT_MS,
  MOD_COMMAND,
  MOD_CONTROL,
  MOD_HYPER,
  MOD_OPTION,
  MOD_SHIFT,
  MODIFIER_AND_CAPSLOCK_KEYS,
  parseEquation,
  SUPPORTED_KEYS,
  toggleModifier,
  validateSingleRule,
  type CommonAppBundle,
  type KeyCategory,
  type KeyMappingPlatform,
  type KeyPreset,
  type ModifierOptionSpec,
  type PlatformCapabilities,
  type RuleKind,
  type RuleSpec,
  type StoredRule,
  type SupportedKeySpec,
} from './keymap';
import { localizedKeywords, tr } from './locales';
import {
  ActionButton,
  C,
  fontSizes,
  fontWeights,
  IconButton,
  InlineCallout,
  lineWidth,
  PILL,
  quietFocusStyle,
  radius,
  bindTheme,
  SectionCard,
  StatusPill,
  ToggleChip,
  type WorkbenchTheme,
} from './theme';

type QuickToolInput = {
  query(): string;
  report(message: string): void;
  openSettings?(): void;
  attach(registration: {
    entries(): readonly {
      readonly id: string;
      readonly title: string;
      readonly icon: 'symbol';
      readonly keywords: readonly string[];
      run(): void;
    }[];
    items?(): readonly {
      readonly id: string;
      readonly title: string;
      readonly detail?: string;
      readonly icon: 'symbol';
      readonly source: string;
      readonly action: string;
      readonly match: number;
      readonly privateQuery?: boolean;
      run(): void;
    }[];
  }): void;
};

type UiActivationContext = {
  readonly source?: {
    readonly stateDomain?: unknown;
    readonly deployment?: unknown;
  };
  readonly instance?: unknown;
  readonly ui?: {
    readonly theme?: WorkbenchTheme;
  };
  readonly desktop?: {
    readonly leases?: DesktopLeasesApi;
    readonly keyMapping?: KeyMappingApi;
  };
};

type AppScopeMode = 'all' | 'if' | 'unless';

type EditorDraft = {
  readonly id: string | null;
  readonly kind: RuleKind;
  readonly fromKey: number;
  readonly fromModifiers: number;
  readonly toKey: number;
  readonly toModifiers: number;
  readonly modFromKey: number;
  readonly modToKey: number;
  readonly tapHoldFromKey: number;
  readonly heldUseHyper: boolean;
  readonly heldKeys: readonly number[];
  readonly hasTapAlone: boolean;
  readonly aloneKey: number;
  readonly aloneModifiers: number;
  readonly aloneTimeoutText: string;
  readonly appScopeMode: AppScopeMode;
  readonly appBundleIds: readonly string[];
};

const STORAGE_KEY = 'maka.keyboard.rules';
const LAUNCHER_BASE_KEYWORDS = [
  'remap',
  'keymap',
  'keyboard',
  'shortcut',
  'capslock',
  'karabiner',
  '改键',
  '改鍵',
  '键位映射',
  '鍵位映射',
];

const REGULAR_CATEGORIES: readonly { readonly id: KeyCategory; readonly titleKey: string }[] = [
  { id: 'letters', titleKey: 'Letters' },
  { id: 'digits', titleKey: 'Digits' },
  { id: 'editing', titleKey: 'Editing' },
  { id: 'arrows', titleKey: 'Arrows' },
  { id: 'function', titleKey: 'Function' },
];

const ALL_CATEGORIES: readonly { readonly id: KeyCategory; readonly titleKey: string }[] = [
  { id: 'modifiers', titleKey: 'Modifiers & Caps' },
  ...REGULAR_CATEGORIES,
];

const RULE_TYPE_OPTIONS: readonly { readonly kind: RuleKind; readonly titleKey: string }[] = [
  { kind: 'tapHold', titleKey: 'Tap-Hold' },
  { kind: 'modifier', titleKey: 'Modifier' },
  { kind: 'chord', titleKey: 'Shortcut' },
];

const APP_SCOPE_OPTIONS: readonly { readonly mode: AppScopeMode; readonly titleKey: string }[] = [
  { mode: 'all', titleKey: 'All apps' },
  { mode: 'if', titleKey: 'Only in selected apps' },
  { mode: 'unless', titleKey: 'Except in selected apps' },
];

const TIMEOUT_PRESETS = [150, 200, 250, 350, 500] as const;

function keysForCategory(
  category: KeyCategory,
  excludeCapsLock = false,
): readonly SupportedKeySpec[] {
  return SUPPORTED_KEYS.filter(
    (k) => k.category === category && (!excludeCapsLock || k.code !== KEY_CAPS_LOCK),
  );
}

function defaultEditorDraft(targetPlatform: KeyMappingPlatform = 'macos'): EditorDraft {
  return {
    id: null,
    kind: targetPlatform === 'macos' ? 'tapHold' : 'modifier',
    fromKey: 0x26,
    fromModifiers: MOD_CONTROL,
    toKey: 0x7d,
    toModifiers: 0,
    modFromKey: KEY_CAPS_LOCK,
    modToKey: targetPlatform === 'windows' ? KEY_ESCAPE : KEY_LEFT_CONTROL,
    tapHoldFromKey: KEY_CAPS_LOCK,
    heldUseHyper: false,
    heldKeys: [KEY_LEFT_CONTROL],
    hasTapAlone: true,
    aloneKey: KEY_ESCAPE,
    aloneModifiers: 0,
    aloneTimeoutText: String(DEFAULT_ALONE_TIMEOUT_MS),
    appScopeMode: 'all',
    appBundleIds: [],
  };
}

function canEditRuleOnPlatform(
  rule: StoredRule,
  capabilities: PlatformCapabilities,
): boolean {
  if (!capabilities.supportsKeyMapping) {
    return false;
  }
  if (rule.kind === 'tapHold' && !capabilities.supportsTapHold) {
    return false;
  }
  const hasAppFilter = Boolean(
    (rule.frontmostApplicationIf && rule.frontmostApplicationIf.length > 0) ||
      (rule.frontmostApplicationUnless && rule.frontmostApplicationUnless.length > 0),
  );
  // Prevent editing app-filtered rules when the app filter UI is hidden so saving can never drop bundle IDs.
  if (hasAppFilter && !capabilities.supportsAppConditions) {
    return false;
  }
  return true;
}

function draftFromStoredRule(rule: StoredRule): EditorDraft {
  const base = defaultEditorDraft();
  const hasUnless = Boolean(rule.frontmostApplicationUnless && rule.frontmostApplicationUnless.length > 0);
  const hasIf = Boolean(rule.frontmostApplicationIf && rule.frontmostApplicationIf.length > 0);
  const appScopeMode: AppScopeMode = hasUnless ? 'unless' : hasIf ? 'if' : 'all';
  const appBundleIds = hasUnless
    ? [...rule.frontmostApplicationUnless!]
    : hasIf
      ? [...rule.frontmostApplicationIf!]
      : [];

  if (rule.kind === 'chord') {
    return {
      ...base,
      id: rule.id,
      kind: 'chord',
      fromKey: rule.fromKey,
      fromModifiers: rule.fromModifiers,
      toKey: rule.toKey,
      toModifiers: rule.toModifiers,
      appScopeMode,
      appBundleIds,
    };
  }
  if (rule.kind === 'modifier') {
    return {
      ...base,
      id: rule.id,
      kind: 'modifier',
      modFromKey: rule.fromKey,
      modToKey: rule.toKey,
      appScopeMode,
      appBundleIds,
    };
  }
  const heldUseHyper = rule.toWhileHeld === MOD_HYPER;
  let heldKeys: number[] = [KEY_LEFT_CONTROL];
  if (rule.toWhileHeldKeys && rule.toWhileHeldKeys.length > 0) {
    heldKeys = [...rule.toWhileHeldKeys];
  } else if (rule.toWhileHeld !== undefined) {
    const derived: number[] = [];
    if (rule.toWhileHeld & MOD_CONTROL) derived.push(KEY_LEFT_CONTROL);
    if (rule.toWhileHeld & MOD_OPTION) derived.push(KEY_LEFT_OPTION);
    if (rule.toWhileHeld & MOD_SHIFT) derived.push(KEY_LEFT_SHIFT);
    if (rule.toWhileHeld & MOD_COMMAND) derived.push(KEY_LEFT_COMMAND);
    heldKeys = derived.length > 0 ? derived : [KEY_LEFT_CONTROL];
  }
  return {
    ...base,
    id: rule.id,
    kind: 'tapHold',
    tapHoldFromKey: rule.fromKey,
    heldUseHyper,
    heldKeys,
    hasTapAlone: Boolean(rule.toIfAlone),
    aloneKey: rule.toIfAlone?.key ?? KEY_ESCAPE,
    aloneModifiers: rule.toIfAlone?.modifiers ?? 0,
    aloneTimeoutText: String(rule.aloneTimeoutMs ?? DEFAULT_ALONE_TIMEOUT_MS),
    appScopeMode,
    appBundleIds,
  };
}

function buildRuleSpecFromDraft(
  draft: EditorDraft,
): { readonly ok: true; readonly spec: RuleSpec } | { readonly ok: false; readonly error: string } {
  const cond: {
    frontmostApplicationIf?: readonly string[];
    frontmostApplicationUnless?: readonly string[];
  } = {};
  if (draft.appScopeMode === 'if') {
    if (draft.appBundleIds.length === 0) {
      return { ok: false, error: 'appScope.emptyWarning' };
    }
    cond.frontmostApplicationIf = [...draft.appBundleIds];
  } else if (draft.appScopeMode === 'unless') {
    if (draft.appBundleIds.length === 0) {
      return { ok: false, error: 'appScope.emptyWarning' };
    }
    cond.frontmostApplicationUnless = [...draft.appBundleIds];
  }

  if (draft.kind === 'chord') {
    return {
      ok: true,
      spec: {
        kind: 'chord',
        fromKey: draft.fromKey,
        fromModifiers: draft.fromModifiers,
        toKey: draft.toKey,
        toModifiers: draft.toModifiers,
        ...cond,
      },
    };
  }

  if (draft.kind === 'modifier') {
    return {
      ok: true,
      spec: {
        kind: 'modifier',
        fromKey: draft.modFromKey,
        toKey: draft.modToKey,
        ...cond,
      },
    };
  }

  let parsedTimeout: number | undefined;
  if (draft.hasTapAlone) {
    const trimmedTimeout = draft.aloneTimeoutText.trim();
    const candidate = /^\d+$/.test(trimmedTimeout) ? Number(trimmedTimeout) : NaN;
    if (
      !Number.isInteger(candidate) ||
      candidate < MIN_ALONE_TIMEOUT_MS ||
      candidate > MAX_ALONE_TIMEOUT_MS
    ) {
      return { ok: false, error: 'invalidAloneTimeout' };
    }
    parsedTimeout = candidate;
  }

  if (!draft.heldUseHyper && draft.heldKeys.length === 0) {
    return { ok: false, error: 'invalidHeldModifiers' };
  }

  return {
    ok: true,
    spec: {
      kind: 'tapHold',
      fromKey: draft.tapHoldFromKey,
      ...(draft.hasTapAlone
        ? {
            toIfAlone:
              draft.aloneModifiers > 0
                ? { key: draft.aloneKey, modifiers: draft.aloneModifiers }
                : { key: draft.aloneKey },
            aloneTimeoutMs: parsedTimeout,
          }
        : {}),
      ...(draft.heldUseHyper
        ? { toWhileHeld: MOD_HYPER }
        : { toWhileHeldKeys: [...draft.heldKeys].sort((a, b) => a - b) }),
      ...cond,
    },
  };
}

function unsupportedDescription(targetPlatform: KeyMappingPlatform): string {
  return targetPlatform === 'windows'
    ? tr('status.unsupportedWindowsDesc')
    : tr('status.unsupportedDesc');
}

function revokeMessage(
  reason: DesktopLeaseRevokeReason,
  targetPlatform: KeyMappingPlatform,
): string {
  switch (reason) {
    case 'userRevoked':
      return tr('revoked.userRevoked');
    case 'permissionRevoked':
      return targetPlatform === 'windows'
        ? tr('revoked.permissionRevokedWindows')
        : tr('revoked.permissionRevoked');
    case 'unavailable':
      return targetPlatform === 'windows'
        ? tr('revoked.unavailableWindows')
        : tr('revoked.unavailable');
    case 'superseded':
      return tr('revoked.superseded');
    default:
      return tr('revoked.other', { reason });
  }
}

function denialMessage(
  reason: DesktopLeaseDeniedReason,
  targetPlatform: KeyMappingPlatform,
): string {
  switch (reason) {
    case 'userDenied':
      return tr('denied.userDenied');
    case 'permissionRequired':
      return targetPlatform === 'windows'
        ? tr('denied.permissionRequiredWindows')
        : tr('denied.permissionRequired');
    case 'busy':
      return tr('denied.busy');
    case 'undeclared':
      return tr('denied.undeclared');
    case 'unsupported':
      return targetPlatform === 'windows'
        ? tr('denied.unsupportedWindows')
        : tr('denied.unsupported');
    default:
      return tr('denied.other', { reason });
  }
}

function localizedRuleError(code: string, targetPlatform: KeyMappingPlatform): string {
  switch (code) {
    case 'selfLoop':
      return tr('err.selfLoop');
    case 'duplicateChord':
      return tr('err.duplicateChord');
    case 'duplicateRule':
      return targetPlatform === 'windows'
        ? tr('err.duplicateRuleWindows')
        : tr('err.duplicateRule');
    case 'conflictingRule':
      return targetPlatform === 'windows'
        ? tr('err.conflictingRuleWindows')
        : tr('err.conflictingRule');
    case 'modifierKeyInChord':
      return targetPlatform === 'windows'
        ? tr('err.modifierKeyInChordWindows')
        : tr('err.modifierKeyInChord');
    case 'invalidModifierFromKey':
      return tr('err.invalidModifierFromKey');
    case 'capsLockAsTarget':
      return tr('err.capsLockAsTarget');
    case 'invalidHeldModifiers':
      return tr('err.invalidHeldModifiers');
    case 'duplicateHeldKey':
      return tr('err.duplicateHeldKey');
    case 'invalidAloneKey':
      return tr('err.invalidAloneKey');
    case 'invalidAloneModifiers':
      return tr('err.invalidAloneModifiers');
    case 'invalidAloneTimeout':
      return tr('err.invalidAloneTimeout');
    case 'tooManyAppConditions':
      return tr('err.tooManyAppConditions');
    case 'invalidBundleId':
      return tr('err.invalidBundleId');
    case 'appScope.emptyWarning':
      return tr('appScope.emptyWarning');
    case 'windowsTapHoldUnsupported':
      return tr('err.windowsTapHoldUnsupported');
    case 'windowsAppConditionUnsupported':
      return tr('err.windowsAppConditionUnsupported');
    case 'windowsReservedCtrlAltDel':
      return tr('err.windowsReservedCtrlAltDel');
    case 'windowsReservedWinL':
      return tr('err.windowsReservedWinL');
    case 'platformUnsupported':
      return tr('err.platformUnsupported');
    case 'tooMany':
      return tr('err.tooMany', { max: MAX_RULES });
    case 'empty':
      return tr('err.empty');
    case 'hostUpgradeRequired':
      return tr('err.hostUpgradeRequired');
    default:
      return code;
  }
}

function localizedFormatRule(
  rule: RuleSpec | StoredRule,
  targetPlatform: KeyMappingPlatform,
): string {
  return formatRule(rule, 'text', {
    platform: targetPlatform,
    tap: tr('fmt.tap'),
    hold: tr('fmt.hold'),
    hyper: tr('fmt.hyper'),
    onlyIn: (apps) => tr('appScope.onlyIn', { apps }),
    exceptIn: (apps) => tr('appScope.exceptIn', { apps }),
  });
}

function ruleKindLabel(kind: RuleKind): string {
  switch (kind) {
    case 'tapHold':
      return tr('Tap-Hold');
    case 'modifier':
      return tr('Modifier');
    default:
      return tr('Shortcut');
  }
}

function statusBadgeMeta(state: ControllerState): {
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  label: string;
  description: string;
} {
  if (!state.supported || state.mappingStatus.status === 'unsupported') {
    return {
      tone: 'neutral',
      label: tr('Unsupported'),
      description: unsupportedDescription(state.platform),
    };
  }
  const isWindows = state.platform === 'windows';
  switch (state.mappingStatus.status) {
    case 'active':
      return {
        tone: 'success',
        label: tr('Active · {count} rules', { count: state.mappingStatus.ruleCount }),
        description: isWindows ? tr('status.activeWindowsDesc') : tr('status.activeDesc'),
      };
    case 'secureInput':
      return {
        tone: 'warning',
        label: tr('Paused for Secure Input'),
        description: tr('status.secureInputDesc'),
      };
    case 'hidMappingUnavailable':
      return {
        tone: 'warning',
        label: tr('Caps Lock mapping unavailable'),
        description: tr('status.hidMappingUnavailableDesc'),
      };
    case 'permissionRequired':
      return {
        tone: 'danger',
        label: tr('Permission required'),
        description: isWindows
          ? tr('status.permissionRequiredWindowsDesc')
          : tr('status.permissionRequiredDesc'),
      };
    case 'unavailable':
      return {
        tone: 'danger',
        label: tr('Unavailable'),
        description: isWindows
          ? tr('status.unavailableWindowsDesc')
          : tr('status.unavailableDesc'),
      };
    case 'invalidRules':
      return {
        tone: 'danger',
        label: tr('Invalid rules'),
        description: state.mappingStatus.error || tr('status.invalidRulesDesc'),
      };
    default:
      return {
        tone: 'neutral',
        label: tr('Inactive'),
        description: isWindows ? tr('status.inactiveWindowsDesc') : tr('status.inactiveDesc'),
      };
  }
}

function KeyGridPicker(props: {
  title: string;
  platform: KeyMappingPlatform;
  keyCode: () => number;
  syncNonce: () => number;
  allowModifiers: boolean;
  excludeCapsLock?: boolean;
  onSelect(nextKey: number): void;
}) {
  const categories = props.allowModifiers ? ALL_CATEGORIES : REGULAR_CATEGORIES;
  const derivedCategory = (): KeyCategory => {
    const spec = getKeySpec(props.keyCode());
    if (spec && (props.allowModifiers || spec.category !== 'modifiers')) {
      return spec.category;
    }
    return categories[0]!.id;
  };
  const pickedCategory = signal<{ readonly nonce: number; readonly value: KeyCategory } | null>(null);
  const category = (): KeyCategory => {
    const picked = pickedCategory();
    return picked && picked.nonce === props.syncNonce() ? picked.value : derivedCategory();
  };
  const currentLabel = () => getKeyLabel(props.keyCode(), props.platform, 'text');

  return (
    <View
      style={{
        padding: 10,
        borderRadius: radius(8),
        backgroundColor: C.panel,
        borderWidth: lineWidth(),
        borderColor: C.lineSoft,
        gap: 8,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text
          style={{
            fontSize: fontSizes.small,
            fontWeight: fontWeights.semibold,
            color: C.text,
          }}
        >
          {props.title}
        </Text>
        <Text
          style={{
            fontSize: fontSizes.small,
            fontWeight: fontWeights.medium,
            color: C.accent,
          }}
        >
          {currentLabel()}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <Each of={categories} key={(cat: (typeof categories)[number]) => cat.id}>
          {(cat) => {
            const active = () => category() === cat().id;
            return (
              <BaseButton
                selected={active()}
                onPress={() => pickedCategory.set({ nonce: props.syncNonce(), value: cat().id })}
                style={{
                  height: 22,
                  paddingHorizontal: 8,
                  borderRadius: radius(5),
                  backgroundColor: active() ? C.selected : 'transparent',
                  borderWidth: lineWidth(),
                  borderColor: active() ? C.accent : C.lineSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                hoverStyle={{ backgroundColor: C.hover }}
                focusVisibleStyle={quietFocusStyle()}
              >
                <Text
                  style={{
                    fontSize: fontSizes.caption,
                    color: active() ? C.accent : C.secondary,
                    fontWeight: active() ? fontWeights.medium : fontWeights.regular,
                  }}
                >
                  {tr(cat().titleKey)}
                </Text>
              </BaseButton>
            );
          }}
        </Each>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
        <Each
          of={keysForCategory(category(), Boolean(props.excludeCapsLock))}
          key={(k: SupportedKeySpec) => String(k.code)}
        >
          {(spec) => {
            const selected = () => props.keyCode() === spec().code;
            const keyLabel = () => getKeyLabel(spec().code, props.platform, 'text');
            return (
              <BaseButton
                selected={selected()}
                accessibilityLabel={props.title + ' ' + keyLabel()}
                onPress={() => props.onSelect(spec().code)}
                style={{
                  minWidth: 32,
                  height: 26,
                  paddingHorizontal: 8,
                  borderRadius: radius(5),
                  backgroundColor: selected() ? C.selected : C.card,
                  borderWidth: lineWidth(),
                  borderColor: selected() ? C.accent : C.lineSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                hoverStyle={{ backgroundColor: C.hover }}
                activeStyle={{ backgroundColor: C.active }}
                focusVisibleStyle={quietFocusStyle()}
              >
                <Text
                  style={{
                    fontSize: fontSizes.small,
                    fontWeight: selected() ? fontWeights.semibold : fontWeights.regular,
                    color: selected() ? C.accent : C.text,
                  }}
                >
                  {keyLabel()}
                </Text>
              </BaseButton>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

function ChordPicker(props: {
  title: string;
  platform: KeyMappingPlatform;
  keyCode: () => number;
  modifiers: () => number;
  syncNonce: () => number;
  onChange(nextKey: number, nextModifiers: number): void;
}) {
  const modifierOptions = getModifierOptions(props.platform);
  const derivedCategory = (): KeyCategory => {
    const found = getKeySpec(props.keyCode());
    return found && found.category !== 'modifiers' ? found.category : 'letters';
  };
  const pickedCategory = signal<{ readonly nonce: number; readonly value: KeyCategory } | null>(null);
  const category = (): KeyCategory => {
    const picked = pickedCategory();
    return picked && picked.nonce === props.syncNonce() ? picked.value : derivedCategory();
  };

  return (
    <View
      style={{
        padding: 10,
        borderRadius: radius(8),
        backgroundColor: C.panel,
        borderWidth: lineWidth(),
        borderColor: C.lineSoft,
        gap: 8,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text
          style={{
            fontSize: fontSizes.small,
            fontWeight: fontWeights.semibold,
            color: C.text,
          }}
        >
          {props.title}
        </Text>
        <Text
          style={{
            fontSize: fontSizes.small,
            fontWeight: fontWeights.medium,
            color: C.accent,
          }}
        >
          {formatChord(props.keyCode(), props.modifiers(), 'text', props.platform)}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>{tr('Modifiers')}</Text>
        <Each of={modifierOptions} key={(m: ModifierOptionSpec) => String(m.bit)}>
          {(mod) => {
            const checked = () => (props.modifiers() & mod().bit) !== 0;
            const chipLabel = () =>
              mod().symbol === mod().name ? mod().name : mod().symbol + ' ' + mod().name;
            return (
              <ToggleChip
                accessibilityLabel={props.title + ' ' + mod().name}
                checked={checked()}
                label={chipLabel()}
                onChange={() =>
                  props.onChange(props.keyCode(), toggleModifier(props.modifiers(), mod().bit))
                }
              />
            );
          }}
        </Each>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>{tr('Key')}</Text>
        <Each of={REGULAR_CATEGORIES} key={(cat: (typeof REGULAR_CATEGORIES)[number]) => cat.id}>
          {(cat) => {
            const active = () => category() === cat().id;
            return (
              <BaseButton
                selected={active()}
                onPress={() => pickedCategory.set({ nonce: props.syncNonce(), value: cat().id })}
                style={{
                  height: 22,
                  paddingHorizontal: 8,
                  borderRadius: radius(5),
                  backgroundColor: active() ? C.selected : 'transparent',
                  borderWidth: lineWidth(),
                  borderColor: active() ? C.accent : C.lineSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                hoverStyle={{ backgroundColor: C.hover }}
                focusVisibleStyle={quietFocusStyle()}
              >
                <Text
                  style={{
                    fontSize: fontSizes.caption,
                    color: active() ? C.accent : C.secondary,
                    fontWeight: active() ? fontWeights.medium : fontWeights.regular,
                  }}
                >
                  {tr(cat().titleKey)}
                </Text>
              </BaseButton>
            );
          }}
        </Each>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
        <Each of={keysForCategory(category())} key={(k: SupportedKeySpec) => String(k.code)}>
          {(spec) => {
            const selected = () => props.keyCode() === spec().code;
            const keyLabel = () => getKeyLabel(spec().code, props.platform, 'text');
            return (
              <BaseButton
                selected={selected()}
                accessibilityLabel={props.title + ' ' + keyLabel()}
                onPress={() => props.onChange(spec().code, props.modifiers())}
                style={{
                  minWidth: 32,
                  height: 26,
                  paddingHorizontal: 8,
                  borderRadius: radius(5),
                  backgroundColor: selected() ? C.selected : C.card,
                  borderWidth: lineWidth(),
                  borderColor: selected() ? C.accent : C.lineSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                hoverStyle={{ backgroundColor: C.hover }}
                activeStyle={{ backgroundColor: C.active }}
                focusVisibleStyle={quietFocusStyle()}
              >
                <Text
                  style={{
                    fontSize: fontSizes.small,
                    fontWeight: selected() ? fontWeights.semibold : fontWeights.regular,
                    color: selected() ? C.accent : C.text,
                  }}
                >
                  {keyLabel()}
                </Text>
              </BaseButton>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

function AppScopeEditor(props: {
  mode: () => AppScopeMode;
  bundleIds: () => readonly string[];
  customInput: Signal<string>;
  bundleError: Signal<string>;
  onChangeMode(next: AppScopeMode): void;
  onChangeBundleIds(next: readonly string[]): void;
}) {
  const { customInput, bundleError } = props;

  const hasBundle = (id: string) =>
    props.bundleIds().some((entry) => entry.toLowerCase() === id.toLowerCase());

  const toggleBundle = (bundleId: string) => {
    bundleError.set('');
    const lower = bundleId.toLowerCase();
    if (hasBundle(lower)) {
      props.onChangeBundleIds(props.bundleIds().filter((b) => b.toLowerCase() !== lower));
      return;
    }
    if (props.bundleIds().length >= MAX_APP_CONDITIONS_PER_RULE) {
      bundleError.set(tr('err.tooManyAppConditions'));
      return;
    }
    props.onChangeBundleIds([...props.bundleIds(), bundleId]);
  };

  const addCustomBundle = () => {
    const trimmed = customInput().trim();
    if (!trimmed) return;
    if (!isValidBundleId(trimmed)) {
      bundleError.set(tr('err.invalidBundleId'));
      return;
    }
    if (hasBundle(trimmed)) {
      customInput.set('');
      bundleError.set('');
      return;
    }
    if (props.bundleIds().length >= MAX_APP_CONDITIONS_PER_RULE) {
      bundleError.set(tr('err.tooManyAppConditions'));
      return;
    }
    props.onChangeBundleIds([...props.bundleIds(), trimmed]);
    customInput.set('');
    bundleError.set('');
  };

  const customAddedBundles = () =>
    props
      .bundleIds()
      .filter(
        (id) => !COMMON_APP_BUNDLES.some((c) => c.bundleId.toLowerCase() === id.toLowerCase()),
      );

  return (
    <View
      style={{
        padding: 10,
        borderRadius: radius(8),
        backgroundColor: C.panel,
        borderWidth: lineWidth(),
        borderColor: C.lineSoft,
        gap: 8,
      }}
    >
      <Text
        style={{
          fontSize: fontSizes.small,
          fontWeight: fontWeights.semibold,
          color: C.text,
        }}
      >
        {tr('App scope')}
      </Text>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Each of={APP_SCOPE_OPTIONS} key={(opt: (typeof APP_SCOPE_OPTIONS)[number]) => opt.mode}>
          {(opt) => {
            const active = () => props.mode() === opt().mode;
            return (
              <ToggleChip
                accessibilityLabel={tr(opt().titleKey)}
                checked={active()}
                label={tr(opt().titleKey)}
                onChange={() => {
                  bundleError.set('');
                  props.onChangeMode(opt().mode);
                }}
              />
            );
          }}
        </Each>
      </View>

      <If when={props.mode() !== 'all'}>
        <View style={{ gap: 8 }}>
          <View style={{ gap: 5 }}>
            <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
              {tr('Common macOS apps')}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Each of={COMMON_APP_BUNDLES} key={(app: CommonAppBundle) => app.bundleId}>
                {(app) => (
                  <ToggleChip
                    accessibilityLabel={app().name + ' (' + app().bundleId + ')'}
                    checked={hasBundle(app().bundleId)}
                    label={app().name}
                    onChange={() => toggleBundle(app().bundleId)}
                  />
                )}
              </Each>
            </View>
          </View>

          <If when={customAddedBundles().length > 0}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Each of={customAddedBundles()} key={(id: string) => id.toLowerCase()}>
                {(id) => (
                  <ToggleChip
                    accessibilityLabel={tr('Delete') + ' ' + id()}
                    checked={true}
                    label={id() + ' ×'}
                    onChange={() => toggleBundle(id())}
                  />
                )}
              </Each>
            </View>
          </If>

          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
              {tr('Custom app bundle ID')}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Input
                  value={customInput()}
                  placeholder={tr('bundleId.placeholder')}
                  onChange={(val: string) => {
                    customInput.set(val);
                    if (bundleError()) bundleError.set('');
                  }}
                  onSubmit={addCustomBundle}
                />
              </View>
              <ActionButton
                label={tr('Add app')}
                icon="plus"
                disabled={!customInput().trim()}
                onPress={addCustomBundle}
              />
            </View>
          </View>

          <If when={Boolean(bundleError())}>
            <Text style={{ fontSize: fontSizes.caption, color: C.danger }}>{bundleError()}</Text>
          </If>
        </View>
      </If>
    </View>
  );
}

function KeyboardSettings(props: {
  snapshot: Signal<ControllerState>;
  controller: KeyboardController;
}) {
  const editor = signal<EditorDraft | null>(null);
  const editorSyncNonce = signal(0);
  const equationText = signal('');
  const editorError = signal('');
  const customBundleInput = signal('');
  const customBundleError = signal('');
  const feedback = signal('');

  const state = () => props.snapshot();
  const targetPlatform = () => state().platform;
  const capabilities = () => state().capabilities;
  const enabledCount = () => state().rules.filter((r) => r.enabled).length;
  const hasIncompatibleEnabled = () => state().incompatibleEnabledRuleIds.length > 0;
  const isRunning = () => isRunningMappingStatus(state().mappingStatus.status);
  const presets = () => getPresetsForPlatform(targetPlatform());
  const modifierPresets = () => presets().filter((p) => p.group === 'karabiner');
  const shortcutPresets = () => presets().filter((p) => p.group === 'shortcuts');
  const availableRuleTypes = () =>
    capabilities().supportsTapHold
      ? RULE_TYPE_OPTIONS
      : RULE_TYPE_OPTIONS.filter((opt) => opt.kind !== 'tapHold');
  const scopeNoteText = () =>
    targetPlatform() === 'windows' ? tr('scope.noteWindows') : tr('scope.note');

  const resetEditorTransient = () => {
    editorError.set('');
    customBundleInput.set('');
    customBundleError.set('');
    editorSyncNonce.set(editorSyncNonce() + 1);
  };

  const openAdd = () => {
    resetEditorTransient();
    equationText.set('');
    editor.set(defaultEditorDraft(targetPlatform()));
  };

  const openEdit = (rule: StoredRule) => {
    if (!canEditRuleOnPlatform(rule, capabilities())) return;
    resetEditorTransient();
    equationText.set(formatRuleEquation(rule, targetPlatform()));
    editor.set(draftFromStoredRule(rule));
  };

  const applyEquationInput = () => {
    const raw = equationText().trim();
    if (!raw) return;
    const plat = targetPlatform();
    const parsed = parseEquation(raw, plat);
    if (!parsed.ok) {
      if (parsed.reason === 'unsupportedKey') {
        editorError.set(tr('err.unsupportedKey', { token: parsed.token ?? '' }));
      } else if (parsed.reason === 'selfLoop') {
        editorError.set(tr('err.selfLoop'));
      } else {
        editorError.set(
          plat === 'windows' ? tr('err.invalidEquationWindows') : tr('err.invalidEquation'),
        );
      }
      return;
    }
    const current = editor();
    if (!current) return;
    editorError.set('');
    editorSyncNonce.set(editorSyncNonce() + 1);
    if (parsed.rule.kind === 'modifier') {
      editor.set({
        ...current,
        kind: 'modifier',
        modFromKey: parsed.rule.fromKey,
        modToKey: parsed.rule.toKey,
      });
    } else {
      editor.set({
        ...current,
        kind: 'chord',
        fromKey: parsed.rule.fromKey,
        fromModifiers: parsed.rule.fromModifiers,
        toKey: parsed.rule.toKey,
        toModifiers: parsed.rule.toModifiers,
      });
    }
  };

  const draftPreview = (): string => {
    const current = editor();
    if (!current) return '';
    const built = buildRuleSpecFromDraft(current);
    if (!built.ok) return '—';
    return localizedFormatRule(built.spec, targetPlatform());
  };

  const draftValidationError = (): string => {
    const current = editor();
    if (!current) return '';
    const plat = targetPlatform();
    const built = buildRuleSpecFromDraft(current);
    if (!built.ok) return localizedRuleError(built.error, plat);
    const editingRule = current.id ? state().rules.find((r) => r.id === current.id) : undefined;
    const peers =
      editingRule && !editingRule.enabled
        ? []
        : state().rules.filter((r) => r.enabled && r.id !== current.id);
    const check = validateSingleRule(built.spec, peers, plat);
    return check.ok ? '' : localizedRuleError(check.code, plat);
  };

  const saveEditor = async () => {
    const current = editor();
    if (!current) return;
    const plat = targetPlatform();
    const built = buildRuleSpecFromDraft(current);
    if (!built.ok) {
      editorError.set(localizedRuleError(built.error, plat));
      return;
    }
    const res = current.id
      ? await props.controller.updateRule(current.id, built.spec)
      : await props.controller.addRule(built.spec, true);
    if (!res.ok) {
      editorError.set(localizedRuleError(res.error ?? '', plat));
      return;
    }
    const wasEdit = Boolean(current.id);
    editor.set(null);
    resetEditorTransient();
    feedback.set(
      tr(wasEdit ? 'Rule saved: {rule}' : 'Rule added: {rule}', {
        rule: localizedFormatRule(built.spec, plat),
      }),
    );
  };

  const handleTogglePreset = async (preset: KeyPreset) => {
    const res = await props.controller.togglePreset(preset);
    if (res.error) {
      feedback.set('');
      return;
    }
    if (!res.active) {
      feedback.set(tr('preset.disabled'));
    } else if (res.disabledConflicts > 0) {
      feedback.set(tr('preset.switched', { count: res.disabledConflicts }));
    } else {
      feedback.set(tr('preset.enabled'));
    }
  };

  const toggleHeldKey = (code: number) => {
    const cur = editor();
    if (!cur) return;
    if (cur.heldUseHyper) {
      editor.set({ ...cur, heldUseHyper: false, heldKeys: [code] });
      editorError.set('');
      return;
    }
    const exists = cur.heldKeys.includes(code);
    const next = exists ? cur.heldKeys.filter((k) => k !== code) : [...cur.heldKeys, code];
    editor.set({ ...cur, heldUseHyper: false, heldKeys: next });
    editorError.set('');
  };

  const meta = () => statusBadgeMeta(state());

  const ruleAppSummary = (rule: StoredRule): string =>
    formatAppConditionSummary(rule, {
      onlyIn: (apps) => tr('appScope.onlyIn', { apps }),
      exceptIn: (apps) => tr('appScope.exceptIn', { apps }),
    });

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View
          style={{
            maxWidth: 700,
            width: '100%',
            alignSelf: 'center',
            paddingHorizontal: 20,
            paddingVertical: 16,
            gap: 14,
          }}
        >
          {/* Status & Lease Card */}
          <SectionCard>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <Text
                  style={{
                    fontSize: fontSizes.title,
                    fontWeight: fontWeights.semibold,
                    color: C.text,
                  }}
                >
                  {tr('Remap keys')}
                </Text>
                <StatusPill tone={meta().tone} label={meta().label} />
              </View>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <If when={isRunning() || state().leaseActive}>
                  <ActionButton
                    label={tr('Disable mapping')}
                    tone="danger"
                    disabled={state().busy}
                    onPress={() => void props.controller.disable()}
                  />
                </If>
                <If when={!isRunning() && !state().leaseActive}>
                  <ActionButton
                    label={tr('Enable mapping')}
                    tone="primary"
                    disabled={
                      !state().loaded ||
                      state().busy ||
                      enabledCount() === 0 ||
                      !state().supported ||
                      hasIncompatibleEnabled()
                    }
                    onPress={() => void props.controller.enableOrReapply()}
                  />
                </If>
                <IconButton
                  icon="refresh"
                  label={tr('Refresh')}
                  disabled={state().busy}
                  onPress={() => void props.controller.refreshStatus()}
                />
              </View>
            </View>

            <Text style={{ fontSize: fontSizes.small, lineHeight: 18, color: C.secondary }}>
              {meta().description}
            </Text>

            <If when={hasIncompatibleEnabled()}>
              <InlineCallout
                tone="warning"
                message={tr('incompatible.banner', {
                  count: state().incompatibleEnabledRuleIds.length,
                })}
              />
            </If>

            <If when={state().needsReapply}>
              <InlineCallout
                tone="warning"
                message={tr('lease.needsReapply')}
                actionLabel={tr('Re-approve & Apply')}
                actionDisabled={
                  !state().loaded ||
                  state().busy ||
                  enabledCount() === 0 ||
                  !state().supported ||
                  hasIncompatibleEnabled()
                }
                onAction={() => void props.controller.enableOrReapply()}
              />
            </If>

            <If when={state().lastRevokeReason !== null}>
              <InlineCallout
                tone={
                  state().lastRevokeReason === 'permissionRevoked' ||
                  state().lastRevokeReason === 'unavailable'
                    ? 'danger'
                    : 'warning'
                }
                message={revokeMessage(state().lastRevokeReason!, targetPlatform())}
                dismissLabel={tr('Dismiss')}
                onDismiss={() => props.controller.clearNotice()}
              />
            </If>

            <If when={state().lastDenialReason !== null}>
              <InlineCallout
                tone={state().lastDenialReason === 'userDenied' ? 'info' : 'danger'}
                message={denialMessage(state().lastDenialReason!, targetPlatform())}
                dismissLabel={tr('Dismiss')}
                onDismiss={() => props.controller.clearNotice()}
              />
            </If>

            <If when={Boolean(state().error)}>
              <InlineCallout
                tone="danger"
                message={localizedRuleError(state().error, targetPlatform())}
                dismissLabel={tr('Dismiss')}
                onDismiss={() => props.controller.clearNotice()}
              />
            </If>

            <If when={Boolean(feedback())}>
              <InlineCallout
                tone="info"
                message={feedback()}
                dismissLabel={tr('Dismiss')}
                onDismiss={() => feedback.set('')}
              />
            </If>
          </SectionCard>

          {/* Quick Presets Section */}
          <If when={presets().length > 0}>
            <SectionCard title={tr('Quick Presets')}>
              <View style={{ gap: 10 }}>
                <View style={{ gap: 6 }}>
                  <Text
                    style={{
                      fontSize: fontSizes.caption,
                      fontWeight: fontWeights.semibold,
                      color: C.muted,
                    }}
                  >
                    {targetPlatform() === 'windows'
                      ? tr('Modifier Presets')
                      : tr('Karabiner-style Presets')}
                  </Text>
                  <Each of={modifierPresets()} key={(preset: KeyPreset) => preset.id}>
                  {(preset) => {
                    const active = () => isPresetEnabled(preset(), state().rules);
                    return (
                      <View
                        style={{
                          paddingVertical: 7,
                          paddingHorizontal: 10,
                          borderRadius: radius(8),
                          backgroundColor: C.panel,
                          borderWidth: lineWidth(),
                          borderColor: active() ? C.accent : C.lineSoft,
                          flexDirection: 'row',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
                          <Text
                            style={{
                              fontSize: fontSizes.small,
                              fontWeight: fontWeights.medium,
                              color: C.text,
                            }}
                          >
                            {tr(preset().titleKey)}
                          </Text>
                          <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
                            {tr(preset().descriptionKey)}
                          </Text>
                        </View>
                        <ToggleChip
                          accessibilityLabel={tr(preset().titleKey)}
                          checked={active()}
                          label={active() ? tr('On') : tr('Off')}
                          disabled={
                            !state().loaded ||
                            state().busy ||
                            (!active() && state().rules.length >= MAX_RULES)
                          }
                          onChange={() => void handleTogglePreset(preset())}
                        />
                      </View>
                    );
                  }}
                </Each>
              </View>

              <View style={{ gap: 6 }}>
                <Text
                  style={{
                    fontSize: fontSizes.caption,
                    fontWeight: fontWeights.semibold,
                    color: C.muted,
                  }}
                >
                  {tr('Shortcut Presets')}
                </Text>
                <Each of={shortcutPresets()} key={(preset: KeyPreset) => preset.id}>
                  {(preset) => {
                    const active = () => isPresetEnabled(preset(), state().rules);
                    return (
                      <View
                        style={{
                          paddingVertical: 7,
                          paddingHorizontal: 10,
                          borderRadius: radius(8),
                          backgroundColor: C.panel,
                          borderWidth: lineWidth(),
                          borderColor: active() ? C.accent : C.lineSoft,
                          flexDirection: 'row',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
                          <Text
                            style={{
                              fontSize: fontSizes.small,
                              fontWeight: fontWeights.medium,
                              color: C.text,
                            }}
                          >
                            {tr(preset().titleKey)}
                          </Text>
                          <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
                            {tr(preset().descriptionKey)}
                          </Text>
                        </View>
                        <ToggleChip
                          accessibilityLabel={tr(preset().titleKey)}
                          checked={active()}
                          label={active() ? tr('On') : tr('Off')}
                          disabled={
                            !state().loaded ||
                            state().busy ||
                            (!active() && state().rules.length >= MAX_RULES)
                          }
                          onChange={() => void handleTogglePreset(preset())}
                        />
                      </View>
                    );
                  }}
                </Each>
              </View>
            </View>
          </SectionCard>
          </If>

          {/* Custom Rules & Editor Section */}
          <SectionCard
            title={tr('Rules ({enabled}/{max})', { enabled: enabledCount(), max: MAX_RULES })}
            trailing={
              <ActionButton
                label={tr('Add rule')}
                icon="plus"
                disabled={
                  !state().loaded ||
                  state().busy ||
                  !capabilities().supportsKeyMapping ||
                  editor() !== null ||
                  state().rules.length >= MAX_RULES
                }
                onPress={openAdd}
              />
            }
          >
            <If when={editor() !== null}>
              <View
                style={{
                  padding: 12,
                  borderRadius: radius(8),
                  backgroundColor: C.surface,
                  borderWidth: lineWidth(),
                  borderColor: C.line,
                  gap: 10,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <Text
                    style={{
                      fontSize: fontSizes.secondary,
                      fontWeight: fontWeights.semibold,
                      color: C.text,
                    }}
                  >
                    {editor()!.id ? tr('Edit rule') : tr('Add rule')}
                  </Text>
                  <Text
                    style={{
                      fontSize: fontSizes.small,
                      fontWeight: fontWeights.semibold,
                      color: C.accent,
                    }}
                  >
                    {tr('Preview')}: {draftPreview()}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
                    {tr('Rule type')}
                  </Text>
                  <Each
                    of={availableRuleTypes()}
                    key={(opt: (typeof RULE_TYPE_OPTIONS)[number]) => opt.kind}
                  >
                    {(opt) => {
                      const active = () => editor()!.kind === opt().kind;
                      return (
                        <ToggleChip
                          accessibilityLabel={tr(opt().titleKey)}
                          checked={active()}
                          label={tr(opt().titleKey)}
                          onChange={() => {
                            const cur = editor();
                            if (cur) editor.set({ ...cur, kind: opt().kind });
                            editorError.set('');
                          }}
                        />
                      );
                    }}
                  </Each>
                </View>

                <If when={capabilities().supportsTapHold && editor()!.kind === 'tapHold'}>
                  <View style={{ gap: 8 }}>
                    <KeyGridPicker
                      title={tr('Source key')}
                      platform={targetPlatform()}
                      keyCode={() => editor()!.tapHoldFromKey}
                      syncNonce={() => editorSyncNonce()}
                      allowModifiers={true}
                      onSelect={(code) => {
                        const cur = editor();
                        if (cur) editor.set({ ...cur, tapHoldFromKey: code });
                        editorError.set('');
                      }}
                    />

                    <View
                      style={{
                        padding: 10,
                        borderRadius: radius(8),
                        backgroundColor: C.panel,
                        borderWidth: lineWidth(),
                        borderColor: C.lineSoft,
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: fontSizes.small,
                          fontWeight: fontWeights.semibold,
                          color: C.text,
                        }}
                      >
                        {tr('While held')}
                      </Text>

                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        <ToggleChip
                          accessibilityLabel={tr('Hyper (Ctrl+Option+Shift+Cmd)')}
                          checked={editor()!.heldUseHyper}
                          label={tr('Hyper (Ctrl+Option+Shift+Cmd)')}
                          onChange={() => {
                            const cur = editor();
                            if (!cur) return;
                            editor.set({
                              ...cur,
                              heldUseHyper: !cur.heldUseHyper,
                              heldKeys:
                                cur.heldKeys.length > 0 ? cur.heldKeys : [KEY_LEFT_CONTROL],
                            });
                            editorError.set('');
                          }}
                        />
                      </View>

                      <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
                        {tr('Side-specific modifiers')}
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        <Each
                          of={INDEPENDENT_MODIFIER_KEYS}
                          key={(k: SupportedKeySpec) => String(k.code)}
                        >
                          {(spec) => {
                            const checked = () =>
                              !editor()!.heldUseHyper && editor()!.heldKeys.includes(spec().code);
                            return (
                              <ToggleChip
                                accessibilityLabel={spec().label}
                                checked={checked()}
                                label={spec().shortLabel + ' ' + spec().label}
                                onChange={() => toggleHeldKey(spec().code)}
                              />
                            );
                          }}
                        </Each>
                      </View>
                    </View>

                    <View
                      style={{
                        padding: 10,
                        borderRadius: radius(8),
                        backgroundColor: C.panel,
                        borderWidth: lineWidth(),
                        borderColor: C.lineSoft,
                        gap: 8,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: fontSizes.small,
                            fontWeight: fontWeights.semibold,
                            color: C.text,
                          }}
                        >
                          {tr('When tapped alone')}
                        </Text>
                        <ToggleChip
                          accessibilityLabel={tr('Emit key on quick tap')}
                          checked={editor()!.hasTapAlone}
                          label={tr('Emit key on quick tap')}
                          onChange={() => {
                            const cur = editor();
                            if (cur) editor.set({ ...cur, hasTapAlone: !cur.hasTapAlone });
                            editorError.set('');
                          }}
                        />
                      </View>

                      <If when={editor()!.hasTapAlone}>
                        <View style={{ gap: 8 }}>
                          <ChordPicker
                            title={tr('Target key')}
                            platform={targetPlatform()}
                            keyCode={() => editor()!.aloneKey}
                            modifiers={() => editor()!.aloneModifiers}
                            syncNonce={() => editorSyncNonce()}
                            onChange={(aloneKey, aloneModifiers) => {
                              const cur = editor();
                              if (cur) editor.set({ ...cur, aloneKey, aloneModifiers });
                              editorError.set('');
                            }}
                          />

                          <View style={{ gap: 5 }}>
                            <View
                              style={{
                                flexDirection: 'row',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                              }}
                            >
                              <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
                                {tr('Tap timeout (ms)')}
                              </Text>
                              <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
                                {tr('tapTimeout.hint')}
                              </Text>
                            </View>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                              <Each of={TIMEOUT_PRESETS} key={(ms: number) => String(ms)}>
                                {(ms) => (
                                  <ToggleChip
                                    accessibilityLabel={String(ms()) + 'ms'}
                                    checked={editor()!.aloneTimeoutText.trim() === String(ms())}
                                    label={String(ms()) + 'ms'}
                                    onChange={() => {
                                      const cur = editor();
                                      if (cur) editor.set({ ...cur, aloneTimeoutText: String(ms()) });
                                      editorError.set('');
                                    }}
                                  />
                                )}
                              </Each>
                              <View style={{ width: 92 }}>
                                <Input
                                  value={editor()!.aloneTimeoutText}
                                  placeholder="250"
                                  onChange={(val: string) => {
                                    const cur = editor();
                                    if (cur) editor.set({ ...cur, aloneTimeoutText: val });
                                    editorError.set('');
                                  }}
                                />
                              </View>
                            </View>
                          </View>
                        </View>
                      </If>
                    </View>
                  </View>
                </If>

                <If when={editor()!.kind === 'modifier'}>
                  <View style={{ gap: 8 }}>
                    <View
                      style={{
                        padding: 10,
                        borderRadius: radius(8),
                        backgroundColor: C.panel,
                        borderWidth: lineWidth(),
                        borderColor: C.lineSoft,
                        gap: 8,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: fontSizes.small,
                            fontWeight: fontWeights.semibold,
                            color: C.text,
                          }}
                        >
                          {tr('Source key')}
                        </Text>
                        <Text
                          style={{
                            fontSize: fontSizes.small,
                            fontWeight: fontWeights.medium,
                            color: C.accent,
                          }}
                        >
                          {getKeyLabel(editor()!.modFromKey, targetPlatform(), 'text')}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        <Each
                          of={MODIFIER_AND_CAPSLOCK_KEYS}
                          key={(k: SupportedKeySpec) => String(k.code)}
                        >
                          {(spec) => {
                            const selected = () => editor()!.modFromKey === spec().code;
                            const labelText = () =>
                              getKeyLabel(spec().code, targetPlatform(), 'text');
                            const chipLabel = () =>
                              targetPlatform() === 'windows'
                                ? labelText()
                                : spec().shortLabel + ' ' + spec().label;
                            return (
                              <ToggleChip
                                accessibilityLabel={labelText()}
                                checked={selected()}
                                label={chipLabel()}
                                onChange={() => {
                                  const cur = editor();
                                  if (cur) editor.set({ ...cur, modFromKey: spec().code });
                                  editorError.set('');
                                }}
                              />
                            );
                          }}
                        </Each>
                      </View>
                    </View>

                    <KeyGridPicker
                      title={tr('Target key')}
                      platform={targetPlatform()}
                      keyCode={() => editor()!.modToKey}
                      syncNonce={() => editorSyncNonce()}
                      allowModifiers={true}
                      excludeCapsLock={true}
                      onSelect={(code) => {
                        const cur = editor();
                        if (cur) editor.set({ ...cur, modToKey: code });
                        editorError.set('');
                      }}
                    />
                  </View>
                </If>

                <If when={editor()!.kind === 'chord'}>
                  <View style={{ gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Input
                          value={equationText()}
                          placeholder={
                            targetPlatform() === 'windows'
                              ? tr('equation.placeholderWindows')
                              : tr('equation.placeholder')
                          }
                          onChange={(val: string) => {
                            equationText.set(val);
                            if (editorError()) editorError.set('');
                          }}
                          onSubmit={applyEquationInput}
                        />
                      </View>
                      <ActionButton
                        label={tr('Apply equation')}
                        disabled={!equationText().trim()}
                        onPress={applyEquationInput}
                      />
                    </View>

                    <ChordPicker
                      title={tr('From')}
                      platform={targetPlatform()}
                      keyCode={() => editor()!.fromKey}
                      modifiers={() => editor()!.fromModifiers}
                      syncNonce={() => editorSyncNonce()}
                      onChange={(fromKey, fromModifiers) => {
                        const cur = editor();
                        if (cur) editor.set({ ...cur, fromKey, fromModifiers });
                        editorError.set('');
                      }}
                    />

                    <ChordPicker
                      title={tr('To')}
                      platform={targetPlatform()}
                      keyCode={() => editor()!.toKey}
                      modifiers={() => editor()!.toModifiers}
                      syncNonce={() => editorSyncNonce()}
                      onChange={(toKey, toModifiers) => {
                        const cur = editor();
                        if (cur) editor.set({ ...cur, toKey, toModifiers });
                        editorError.set('');
                      }}
                    />
                  </View>
                </If>

                <If when={capabilities().supportsAppConditions}>
                  <AppScopeEditor
                    mode={() => editor()!.appScopeMode}
                    bundleIds={() => editor()!.appBundleIds}
                    customInput={customBundleInput}
                    bundleError={customBundleError}
                    onChangeMode={(appScopeMode) => {
                      const cur = editor();
                      if (cur) editor.set({ ...cur, appScopeMode });
                      editorError.set('');
                    }}
                    onChangeBundleIds={(appBundleIds) => {
                      const cur = editor();
                      if (cur) editor.set({ ...cur, appBundleIds });
                      editorError.set('');
                    }}
                  />
                </If>

                <If when={Boolean(editorError() || draftValidationError())}>
                  <InlineCallout
                    tone="danger"
                    message={editorError() || draftValidationError()}
                  />
                </If>

                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: 8,
                  }}
                >
                  <ActionButton
                    label={tr('Cancel')}
                    tone="quiet"
                    onPress={() => {
                      editor.set(null);
                      resetEditorTransient();
                    }}
                  />
                  <ActionButton
                    label={tr('Save rule')}
                    tone="primary"
                    disabled={Boolean(draftValidationError()) || state().busy}
                    onPress={() => void saveEditor()}
                  />
                </View>
              </View>
            </If>

            <If when={!state().loaded}>
              <View style={{ paddingVertical: 8 }}>
                <Text style={{ fontSize: fontSizes.small, color: C.muted }}>
                  {tr('Loading saved rules…')}
                </Text>
              </View>
            </If>

            <If when={state().loaded && state().rules.length === 0 && editor() === null}>
              <View style={{ paddingVertical: 8, gap: 6 }}>
                <If when={capabilities().supportsKeyMapping}>
                  <Text style={{ fontSize: fontSizes.small, color: C.muted }}>
                    {tr('No rules yet. Add a rule or turn on a quick preset above.')}
                  </Text>
                  <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
                    {scopeNoteText()}
                  </Text>
                </If>
                <If when={!capabilities().supportsKeyMapping}>
                  <Text style={{ fontSize: fontSizes.small, color: C.muted }}>
                    {unsupportedDescription(targetPlatform())}
                  </Text>
                </If>
              </View>
            </If>

            <Each of={state().rules} key={(r: StoredRule) => r.id}>
              {(rule) => {
                const appSummary = () => ruleAppSummary(rule());
                const formattedCore = () =>
                  localizedFormatRule(
                    {
                      ...rule(),
                      frontmostApplicationIf: undefined,
                      frontmostApplicationUnless: undefined,
                    },
                    targetPlatform(),
                  );
                const formattedFull = () => localizedFormatRule(rule(), targetPlatform());
                const compat = () =>
                  checkRulePlatformCompatibility(rule(), targetPlatform());
                const editable = () => canEditRuleOnPlatform(rule(), capabilities());
                return (
                  <View
                    style={{
                      paddingVertical: 8,
                      paddingHorizontal: 10,
                      borderRadius: radius(8),
                      backgroundColor: C.panel,
                      borderWidth: lineWidth(),
                      borderColor: !compat().compatible && rule().enabled
                        ? C.warning
                        : rule().enabled
                          ? C.line
                          : C.lineSoft,
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      opacity: rule().enabled ? 1 : 0.62,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 180, gap: 3 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 6,
                        }}
                      >
                        <View
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 1,
                            borderRadius: radius(PILL),
                            backgroundColor: C.card,
                            borderWidth: lineWidth(),
                            borderColor: C.lineSoft,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: fontSizes.caption,
                              color: C.muted,
                              fontWeight: fontWeights.medium,
                            }}
                          >
                            {ruleKindLabel(rule().kind)}
                          </Text>
                        </View>
                        <If when={!compat().compatible}>
                          <StatusPill tone="warning" label={tr('incompatible.badge')} />
                        </If>
                        <Text
                          style={{
                            fontSize: fontSizes.small,
                            fontWeight: fontWeights.medium,
                            color: C.text,
                          }}
                        >
                          {formattedCore()}
                        </Text>
                      </View>
                      <If when={Boolean(appSummary())}>
                        <Text style={{ fontSize: fontSizes.caption, color: C.accent }}>
                          {appSummary()}
                        </Text>
                      </If>
                      <If when={!compat().compatible}>
                        <Text style={{ fontSize: fontSizes.caption, color: C.warning }}>
                          {localizedRuleError(compat().issues[0]!, targetPlatform())}
                        </Text>
                      </If>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <ToggleChip
                        accessibilityLabel={(rule().enabled ? tr('Disable') : tr('Enable')) + ' ' + formattedFull()}
                        checked={rule().enabled}
                        label={rule().enabled ? tr('Enabled') : tr('Disabled')}
                        disabled={state().busy || (!rule().enabled && !compat().compatible)}
                        onChange={() => void props.controller.toggleRule(rule().id)}
                      />
                      <If when={editable()}>
                        <IconButton
                          icon="edit"
                          label={tr('Edit') + ' · ' + formattedFull()}
                          disabled={state().busy}
                          onPress={() => openEdit(rule())}
                        />
                      </If>
                      <IconButton
                        icon="trash"
                        label={tr('Delete') + ' · ' + formattedFull()}
                        disabled={state().busy}
                        onPress={() => void props.controller.removeRule(rule().id)}
                      />
                    </View>
                  </View>
                );
              }}
            </Each>

            <If when={state().rules.length > 0}>
              <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>{scopeNoteText()}</Text>
            </If>
          </SectionCard>
        </View>
      </Scroll>
    </View>
  );
}

function KeyboardLauncherTool(props: {
  input: QuickToolInput;
  snapshot: Signal<ControllerState>;
  controller: KeyboardController;
}) {
  const keywords = () => localizedKeywords(LAUNCHER_BASE_KEYWORDS, 'launcher.keywords');

  props.input.attach({
    entries: () => [
      {
        id: 'remap',
        title: tr('Remap keys'),
        icon: 'symbol',
        keywords: keywords(),
        run: () => {
          if (props.input.openSettings) {
            props.input.openSettings();
          } else {
            props.input.report(unsupportedDescription(props.snapshot().platform));
          }
        },
      },
    ],
    items: () => {
      const expr = afterKeyword(props.input.query(), keywords());
      if (!expr) return [];
      const current = props.snapshot();
      if (!current.supported) {
        const detail = unsupportedDescription(current.platform);
        return [
          {
            id: 'unsupported-host',
            title: tr('Remap keys'),
            detail,
            icon: 'symbol',
            source: tr('Keyboard Tools'),
            action: tr('Remap keys'),
            match: 1,
            privateQuery: true,
            run: () => {
              if (props.input.openSettings) {
                props.input.openSettings();
              } else {
                props.input.report(detail);
              }
            },
          },
        ];
      }
      const parsed = parseEquation(expr, current.platform);
      if (!parsed.ok) {
        const detail =
          parsed.reason === 'unsupportedKey'
            ? tr('err.unsupportedKey', { token: parsed.token ?? '' })
            : parsed.reason === 'selfLoop'
              ? tr('err.selfLoop')
              : current.platform === 'windows'
                ? tr('err.invalidEquationWindows')
                : tr('err.invalidEquation');
        return [
          {
            id: 'invalid-equation',
            title: tr('Add rule'),
            detail,
            icon: 'symbol',
            source: tr('Keyboard Tools'),
            action: tr('Remap keys'),
            match: 1,
            privateQuery: true,
            run: () => {
              props.input.report(detail);
            },
          },
        ];
      }
      const compat = checkRulePlatformCompatibility(parsed.rule, current.platform);
      if (!compat.compatible) {
        const detail = localizedRuleError(compat.issues[0]!, current.platform);
        return [
          {
            id: 'incompatible-equation',
            title: tr('Add rule'),
            detail,
            icon: 'symbol',
            source: tr('Keyboard Tools'),
            action: tr('Remap keys'),
            match: 1,
            privateQuery: true,
            run: () => {
              props.input.report(detail);
            },
          },
        ];
      }
      const formatted = localizedFormatRule(parsed.rule, current.platform);
      return [
        {
          id: 'add-equation',
          title: tr('Add rule'),
          detail: formatted,
          icon: 'symbol',
          source: tr('Keyboard Tools'),
          action: tr('Add rule'),
          match: 0,
          privateQuery: true,
          run: () => {
            void props.controller.addRule(parsed.rule, true).then((res) => {
              if (!res.ok) {
                props.input.report(localizedRuleError(res.error ?? '', current.platform));
              } else if (props.input.openSettings) {
                props.input.openSettings();
              } else {
                props.input.report(tr('Rule added: {rule}', { rule: formatted }));
              }
            });
          },
        },
      ];
    },
  });

  return null;
}

export function activate(context: UiActivationContext) {
  const unbindTheme = bindTheme(context.ui?.theme ?? null);
  const capabilities = getPlatformCapabilities(platform.os);
  const controller = createKeyboardController({
    platform: platform.os,
    leases: context.desktop?.leases,
    keyMapping: context.desktop?.keyMapping,
    storage: Storage,
    storageKey: STORAGE_KEY,
    formatSummary: (count) =>
      capabilities.platform === 'windows'
        ? tr('lease.summaryWindows', { count })
        : tr('lease.summary', { count }),
    formatMoreRules: (count) => tr('lease.moreRules', { count }),
  });

  const snapshot = signal<ControllerState>(controller.getState());
  const unsubscribe = controller.subscribe((next) => snapshot.set(next));
  controller.start();

  cleanup(() => {
    unsubscribe();
    controller.dispose();
    unbindTheme();
  });

  return {
    prepareReload: async () => {
      await controller.flush();
      return null;
    },
    exports: {
      preferences: {
        kind: 'settings' as const,
        search: () => [
          {
            id: 'keyboard.remap',
            title: tr('Remap keys'),
            keywords: localizedKeywords(LAUNCHER_BASE_KEYWORDS, 'launcher.keywords'),
            group: tr('Keyboard Tools'),
          },
        ],
        render: (): JSX.Element => (
          <KeyboardSettings snapshot={snapshot} controller={controller} />
        ),
      },
      tool: {
        kind: 'view' as const,
        contract: 'maka.quick-launcher.tool',
        render: ({ input }: { input: QuickToolInput }): JSX.Element | null =>
          getPlatformCapabilities(platform.os).supportsKeyMapping &&
          platform.idiom !== 'terminal' ? (
            <KeyboardLauncherTool
              input={input}
              snapshot={snapshot}
              controller={controller}
            />
          ) : null,
      },
    },
  };
}
