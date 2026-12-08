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
  type ControllerState,
  type KeyMappingApi,
  type DesktopLeaseDeniedReason,
  type DesktopLeaseRevokeReason,
  type DesktopLeasesApi,
  type KeyboardController,
} from './controller';
import {
  afterKeyword,
  formatChord,
  formatRule,
  KEY_PRESETS,
  MAX_RULES,
  MOD_CONTROL,
  MODIFIER_OPTIONS,
  parseEquation,
  SUPPORTED_KEYS,
  toggleModifier,
  validateSingleRule,
  type KeyCategory,
  type KeyMappingRule,
  type KeyPreset,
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
  quietFocusStyle,
  radius,
  SectionCard,
  StatusPill,
  ToggleChip,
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
  readonly desktop?: {
    readonly leases?: DesktopLeasesApi;
    readonly keyMapping?: KeyMappingApi;
  };
};

type EditorDraft = {
  readonly id: string | null;
  readonly fromKey: number;
  readonly fromModifiers: number;
  readonly toKey: number;
  readonly toModifiers: number;
};

const STORAGE_KEY = 'maka.keyboard.rules';
const LAUNCHER_BASE_KEYWORDS = [
  'remap',
  'keymap',
  'keyboard',
  'shortcut',
  '改键',
  '改鍵',
  '键位映射',
  '鍵位映射',
];

const KEY_CATEGORIES: readonly { readonly id: KeyCategory; readonly titleKey: string }[] = [
  { id: 'letters', titleKey: 'Letters' },
  { id: 'digits', titleKey: 'Digits' },
  { id: 'editing', titleKey: 'Editing' },
  { id: 'arrows', titleKey: 'Arrows' },
];

function keysForCategory(category: KeyCategory): readonly SupportedKeySpec[] {
  return SUPPORTED_KEYS.filter((k) => k.category === category);
}

function revokeMessage(reason: DesktopLeaseRevokeReason): string {
  switch (reason) {
    case 'userRevoked':
      return tr('revoked.userRevoked');
    case 'permissionRevoked':
      return tr('revoked.permissionRevoked');
    case 'unavailable':
      return tr('revoked.unavailable');
    case 'superseded':
      return tr('revoked.superseded');
    default:
      return tr('revoked.other', { reason });
  }
}

function denialMessage(reason: DesktopLeaseDeniedReason): string {
  switch (reason) {
    case 'userDenied':
      return tr('denied.userDenied');
    case 'permissionRequired':
      return tr('denied.permissionRequired');
    case 'busy':
      return tr('denied.busy');
    case 'undeclared':
      return tr('denied.undeclared');
    case 'unsupported':
      return tr('denied.unsupported');
    default:
      return tr('denied.other', { reason });
  }
}

function localizedRuleError(code: string): string {
  switch (code) {
    case 'selfLoop':
      return tr('err.selfLoop');
    case 'duplicateChord':
      return tr('err.duplicateChord');
    case 'tooMany':
      return tr('err.tooMany', { max: MAX_RULES });
    case 'empty':
      return tr('err.empty');
    default:
      return code;
  }
}

function statusBadgeMeta(state: ControllerState): {
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  label: string;
  description: string;
} {
  switch (state.mappingStatus.status) {
    case 'active':
      return {
        tone: 'success',
        label: tr('Active · {count} rules', { count: state.mappingStatus.ruleCount }),
        description: tr('status.activeDesc'),
      };
    case 'secureInput':
      return {
        tone: 'warning',
        label: tr('Paused for Secure Input'),
        description: tr('status.secureInputDesc'),
      };
    case 'permissionRequired':
      return {
        tone: 'danger',
        label: tr('Permission required'),
        description: tr('status.permissionRequiredDesc'),
      };
    case 'unavailable':
      return {
        tone: 'danger',
        label: tr('Unavailable'),
        description: tr('status.unavailableDesc'),
      };
    case 'invalidRules':
      return {
        tone: 'danger',
        label: tr('Invalid rules'),
        description: state.mappingStatus.error || tr('status.invalidRulesDesc'),
      };
    case 'unsupported':
      return {
        tone: 'neutral',
        label: tr('Unsupported'),
        description: tr('status.unsupportedDesc'),
      };
    default:
      return {
        tone: 'neutral',
        label: tr('Inactive'),
        description: tr('status.inactiveDesc'),
      };
  }
}

function ChordPicker(props: {
  title: string;
  keyCode: () => number;
  modifiers: () => number;
  onChange(nextKey: number, nextModifiers: number): void;
}) {
  const initialCategory = (): KeyCategory => {
    const found = SUPPORTED_KEYS.find((k) => k.code === props.keyCode());
    return found?.category ?? 'letters';
  };
  const category = signal<KeyCategory>(initialCategory());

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
          {formatChord(props.keyCode(), props.modifiers())}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>{tr('Modifiers')}</Text>
        <Each of={MODIFIER_OPTIONS} key={(m: (typeof MODIFIER_OPTIONS)[number]) => String(m.bit)}>
          {(mod) => {
            const checked = () => (props.modifiers() & mod().bit) !== 0;
            return (
              <ToggleChip
                accessibilityLabel={`${props.title} ${mod().name}`}
                checked={checked()}
                label={`${mod().symbol} ${mod().name}`}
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
        <Each of={KEY_CATEGORIES} key={(cat: (typeof KEY_CATEGORIES)[number]) => cat.id}>
          {(cat) => {
            const active = () => category() === cat().id;
            return (
              <BaseButton
                selected={active()}
                onPress={() => category.set(cat().id)}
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
            return (
              <BaseButton
                selected={selected()}
                accessibilityLabel={`${props.title} ${spec().label}`}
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
                  {spec().label}
                </Text>
              </BaseButton>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

function KeyboardSettings(props: {
  snapshot: Signal<ControllerState>;
  controller: KeyboardController;
}) {
  const editor = signal<EditorDraft | null>(null);
  const equationText = signal('');
  const editorError = signal('');
  const feedback = signal('');

  const state = () => props.snapshot();
  const enabledCount = () => state().rules.filter((r) => r.enabled).length;
  const isRunning = () =>
    state().mappingStatus.status === 'active' || state().mappingStatus.status === 'secureInput';

  const openAdd = () => {
    editorError.set('');
    equationText.set('');
    editor.set({
      id: null,
      fromKey: 0x26, // J
      fromModifiers: MOD_CONTROL,
      toKey: 0x7d, // Down
      toModifiers: 0,
    });
  };

  const openEdit = (rule: StoredRule) => {
    editorError.set('');
    equationText.set(formatRule(rule));
    editor.set({
      id: rule.id,
      fromKey: rule.fromKey,
      fromModifiers: rule.fromModifiers,
      toKey: rule.toKey,
      toModifiers: rule.toModifiers,
    });
  };

  const applyEquationInput = () => {
    const raw = equationText().trim();
    if (!raw) return;
    const parsed = parseEquation(raw);
    if (!parsed.ok) {
      if (parsed.reason === 'unsupportedKey') {
        editorError.set(tr('err.unsupportedKey', { token: parsed.token ?? '' }));
      } else if (parsed.reason === 'selfLoop') {
        editorError.set(tr('err.selfLoop'));
      } else {
        editorError.set(tr('err.invalidEquation'));
      }
      return;
    }
    const current = editor();
    if (!current) return;
    editorError.set('');
    editor.set({
      ...current,
      fromKey: parsed.rule.fromKey,
      fromModifiers: parsed.rule.fromModifiers,
      toKey: parsed.rule.toKey,
      toModifiers: parsed.rule.toModifiers,
    });
  };

  const draftValidationError = (): string => {
    const current = editor();
    if (!current) return '';
    const peers = state().rules.filter((r) => r.enabled && r.id !== current.id);
    const check = validateSingleRule(current, peers);
    return check.ok ? '' : localizedRuleError(check.code);
  };

  const saveEditor = async () => {
    const current = editor();
    if (!current) return;
    const rule: KeyMappingRule = {
      fromKey: current.fromKey,
      fromModifiers: current.fromModifiers,
      toKey: current.toKey,
      toModifiers: current.toModifiers,
    };
    const res = current.id
      ? await props.controller.updateRule(current.id, rule)
      : await props.controller.addRule(rule, true);
    if (!res.ok) {
      editorError.set(localizedRuleError(res.error ?? ''));
      return;
    }
    editor.set(null);
    editorError.set('');
    feedback.set(tr('Rule added: {rule}', { rule: formatRule(rule) }));
  };

  const applyPreset = async (preset: KeyPreset) => {
    const res = await props.controller.applyPreset(preset.rules);
    if (res.added > 0) {
      feedback.set(tr('preset.added', { added: res.added }));
    } else {
      feedback.set(tr('preset.allExist'));
    }
  };

  const meta = () => statusBadgeMeta(state());

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View
          style={{
            maxWidth: 680,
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
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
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

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <If when={state().needsReapply}>
                  <ActionButton
                    label={tr('Re-approve & Apply')}
                    tone="primary"
                    disabled={state().busy || enabledCount() === 0 || !state().supported}
                    onPress={() => void props.controller.enableOrReapply()}
                  />
                </If>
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
                    disabled={state().busy || enabledCount() === 0 || !state().supported}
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

            <If when={state().needsReapply}>
              <InlineCallout
                tone="warning"
                message={tr('lease.needsReapply')}
                actionLabel={tr('Re-approve & Apply')}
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
                message={revokeMessage(state().lastRevokeReason!)}
                dismissLabel={tr('Dismiss')}
                onDismiss={() => props.controller.clearNotice()}
              />
            </If>

            <If when={state().lastDenialReason !== null}>
              <InlineCallout
                tone={state().lastDenialReason === 'userDenied' ? 'info' : 'danger'}
                message={denialMessage(state().lastDenialReason!)}
                dismissLabel={tr('Dismiss')}
                onDismiss={() => props.controller.clearNotice()}
              />
            </If>

            <If when={Boolean(state().error)}>
              <InlineCallout
                tone="danger"
                message={localizedRuleError(state().error)}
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

          {/* Rules Section */}
          <SectionCard
            title={tr('Rules ({enabled}/{max})', { enabled: enabledCount(), max: MAX_RULES })}
            trailing={
              <ActionButton
                label={tr('Add rule')}
                icon="plus"
                disabled={state().busy || editor() !== null || state().rules.length >= MAX_RULES}
                onPress={openAdd}
              />
            }
          >
            <If when={editor() !== null}>
              <View
                style={{
                  padding: 10,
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
                    {tr('Preview')}: {formatRule(editor()!)}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Input
                      value={equationText()}
                      placeholder={tr('equation.placeholder')}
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
                  keyCode={() => editor()!.fromKey}
                  modifiers={() => editor()!.fromModifiers}
                  onChange={(fromKey, fromModifiers) => {
                    const cur = editor();
                    if (cur) editor.set({ ...cur, fromKey, fromModifiers });
                    if (editorError()) editorError.set('');
                  }}
                />

                <ChordPicker
                  title={tr('To')}
                  keyCode={() => editor()!.toKey}
                  modifiers={() => editor()!.toModifiers}
                  onChange={(toKey, toModifiers) => {
                    const cur = editor();
                    if (cur) editor.set({ ...cur, toKey, toModifiers });
                    if (editorError()) editorError.set('');
                  }}
                />

                <Text style={{ fontSize: fontSizes.caption, lineHeight: 16, color: C.muted }}>
                  {tr('scope.note')}
                </Text>

                <If when={Boolean(editorError() || draftValidationError())}>
                  <InlineCallout
                    tone="danger"
                    message={editorError() || draftValidationError()}
                  />
                </If>

                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 6 }}>
                  <ActionButton
                    label={tr('Cancel')}
                    tone="quiet"
                    onPress={() => {
                      editor.set(null);
                      editorError.set('');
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

            <If when={state().rules.length === 0 && editor() === null}>
              <Text style={{ fontSize: fontSizes.small, color: C.muted }}>
                {tr('No rules yet. Add a rule or apply a preset below.')}
              </Text>
            </If>

            <Each of={state().rules} key={(rule: StoredRule) => rule.id}>
              {(rule) => (
                <View
                  style={{
                    paddingVertical: 6,
                    paddingHorizontal: 8,
                    borderRadius: radius(8),
                    backgroundColor: C.panel,
                    borderWidth: lineWidth(),
                    borderColor: C.lineSoft,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text
                      style={{
                        fontSize: fontSizes.secondary,
                        fontWeight: fontWeights.medium,
                        color: rule().enabled ? C.text : C.muted,
                      }}
                    >
                      {formatRule(rule())}
                    </Text>
                    <Text style={{ fontSize: fontSizes.caption, color: C.muted }}>
                      {formatRule(rule(), 'symbols')}
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    <ToggleChip
                      accessibilityLabel={`${rule().enabled ? tr('Disable') : tr('Enable')} · ${formatRule(rule())}`}
                      checked={rule().enabled}
                      label={rule().enabled ? tr('Enabled') : tr('Disabled')}
                      disabled={state().busy}
                      onChange={() => void props.controller.toggleRule(rule().id)}
                    />
                    <IconButton
                      icon="edit"
                      label={`${tr('Edit')} · ${formatRule(rule())}`}
                      disabled={state().busy || editor() !== null}
                      onPress={() => openEdit(rule())}
                    />
                    <IconButton
                      icon="trash"
                      label={`${tr('Delete')} · ${formatRule(rule())}`}
                      disabled={state().busy}
                      onPress={() => void props.controller.removeRule(rule().id)}
                    />
                  </View>
                </View>
              )}
            </Each>
          </SectionCard>

          {/* Presets Section */}
          <SectionCard title={tr('Presets')}>
            <View style={{ gap: 6 }}>
              <Each of={KEY_PRESETS} key={(preset: KeyPreset) => preset.id}>
                {(preset) => (
                  <View
                    style={{
                      paddingVertical: 6,
                      paddingHorizontal: 8,
                      borderRadius: radius(8),
                      backgroundColor: C.panel,
                      borderWidth: lineWidth(),
                      borderColor: C.lineSoft,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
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
                    <ActionButton
                      label={tr('Add rule')}
                      icon="plus"
                      disabled={state().busy || state().rules.length >= MAX_RULES}
                      onPress={() => void applyPreset(preset())}
                    />
                  </View>
                )}
              </Each>
            </View>
          </SectionCard>
        </View>
      </Scroll>
    </View>
  );
}

function KeyboardLauncherTool(props: {
  input: QuickToolInput;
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
            props.input.report(tr('status.unsupportedDesc'));
          }
        },
      },
    ],
    items: () => {
      const expr = afterKeyword(props.input.query(), keywords());
      if (!expr) return [];
      const parsed = parseEquation(expr);
      if (!parsed.ok) {
        const detail =
          parsed.reason === 'unsupportedKey'
            ? tr('err.unsupportedKey', { token: parsed.token ?? '' })
            : parsed.reason === 'selfLoop'
              ? tr('err.selfLoop')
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
      const formatted = formatRule(parsed.rule);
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
                props.input.report(localizedRuleError(res.error ?? ''));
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
  const controller = createKeyboardController({
    leases: context.desktop?.leases,
    keyMapping: context.desktop?.keyMapping,
    storage: Storage,
    storageKey: STORAGE_KEY,
    formatSummary: (count) => tr('lease.summary', { count }),
    formatMoreRules: (count) => tr('lease.moreRules', { count }),
  });

  const snapshot = signal<ControllerState>(controller.getState());
  const unsubscribe = controller.subscribe((next) => snapshot.set(next));
  controller.start();

  cleanup(() => {
    unsubscribe();
    controller.dispose();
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
          platform.os === 'macos' && platform.idiom !== 'terminal' ? (
            <KeyboardLauncherTool input={input} controller={controller} />
          ) : null,
      },
    },
  };
}
