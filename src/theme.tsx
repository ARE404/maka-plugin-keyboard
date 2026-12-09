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

import { colorScheme, platform, Text, View, type JSX, type ViewStyle } from 'nsh';
import { Button as BaseButton } from 'nsh/base';
import { PanelIcon, type PanelIconName } from './icons';

const DARK = {
  background: '#111418',
  surface: '#1d2025',
  raised: '#21252b',
  text: '#eef1f5',
  secondary: '#c3c9d1',
  muted: '#8e97a2',
  accent: '#6cbcf0',
  onAccent: '#0f1215',
  action: '#eef1f5',
  actionHover: '#d3d9e1',
  onAction: '#12161c',
  success: '#6dd19c',
  successFill: '#6dd19c1c',
  danger: '#f48a8a',
  dangerFill: '#f48a8a1e',
  dangerHover: '#f48a8a30',
  warning: '#e7b86b',
  warningFill: '#e7b86b1e',
  line: '#eef1f51c',
  lineSoft: '#eef1f512',
  hover: '#eef1f514',
  active: '#eef1f522',
  selected: '#6cbcf024',
} as const;

const LIGHT = {
  background: '#ffffff',
  surface: '#f3f5f7',
  raised: '#e9ecf0',
  text: '#12161c',
  secondary: '#3d444e',
  muted: '#5f6772',
  accent: '#1a6aa8',
  onAccent: '#ffffff',
  action: '#12161c',
  actionHover: '#2d343e',
  onAction: '#ffffff',
  success: '#1d7a4c',
  successFill: '#1d7a4c14',
  danger: '#c43c3c',
  dangerFill: '#c43c3c14',
  dangerHover: '#c43c3c22',
  warning: '#9a5b00',
  warningFill: '#9a5b0014',
  line: '#12161c17',
  lineSoft: '#12161c0f',
  hover: '#12161c0d',
  active: '#12161c17',
  selected: '#1a6aa81a',
} as const;

const isDark = () => platform.idiom === 'terminal' || colorScheme() !== 'light';
const palette = () => (isDark() ? DARK : LIGHT);

export const C = {
  get panel() { return palette().background; },
  get card() { return isDark() ? DARK.raised : LIGHT.surface; },
  get surface() { return palette().surface; },
  get text() { return palette().text; },
  get secondary() { return palette().secondary; },
  get muted() { return palette().muted; },
  get accent() { return palette().accent; },
  get onAccent() { return palette().onAccent; },
  get action() { return palette().action; },
  get actionHover() { return palette().actionHover; },
  get onAction() { return palette().onAction; },
  get success() { return palette().success; },
  get successFill() { return palette().successFill; },
  get danger() { return palette().danger; },
  get dangerFill() { return palette().dangerFill; },
  get dangerHover() { return palette().dangerHover; },
  get warning() { return palette().warning; },
  get warningFill() { return palette().warningFill; },
  get line() { return palette().line; },
  get lineSoft() { return palette().lineSoft; },
  get hover() { return palette().hover; },
  get active() { return palette().active; },
  get selected() { return palette().selected; },
};

export const PILL = 999;
export const radius = (n: number) => n;
export const lineWidth = () => 1;

export const fontSizes = {
  caption: 11,
  small: 12,
  secondary: 13,
  body: 14,
  title: 15,
} as const;

export const fontWeights = {
  regular: '400',
  medium: '500',
  semibold: '600',
} as const;

export const quietFocusStyle = () => ({
  outlineWidth: 2,
  outlineColor: C.accent,
  outlineOffset: -2,
});

export function ActionButton(props: {
  label: string;
  icon?: PanelIconName;
  tone?: 'primary' | 'default' | 'quiet' | 'danger';
  disabled?: boolean;
  style?: ViewStyle;
  onPress(): void;
}) {
  const tone = () => props.tone ?? 'default';
  const bg = () => {
    switch (tone()) {
      case 'primary':
        return C.action;
      case 'danger':
        return C.dangerFill;
      case 'quiet':
        return 'transparent';
      default:
        return C.card;
    }
  };
  const hoverBg = () => {
    switch (tone()) {
      case 'primary':
        return C.actionHover;
      case 'danger':
        return C.dangerHover;
      default:
        return C.hover;
    }
  };
  const fg = () => {
    switch (tone()) {
      case 'primary':
        return C.onAction;
      case 'danger':
        return C.danger;
      default:
        return C.text;
    }
  };
  const borderColor = () => {
    switch (tone()) {
      case 'primary':
      case 'quiet':
        return 'transparent';
      case 'danger':
        return C.danger;
      default:
        return C.line;
    }
  };

  return (
    <BaseButton
      disabled={props.disabled}
      onPress={props.onPress}
      style={{
        height: 28,
        paddingHorizontal: 10,
        borderRadius: radius(6),
        backgroundColor: bg(),
        borderWidth: tone() === 'primary' || tone() === 'quiet' ? 0 : lineWidth(),
        borderColor: borderColor(),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        flexShrink: 0,
        ...(props.style ?? {}),
      }}
      hoverStyle={{ backgroundColor: hoverBg() }}
      activeStyle={{ backgroundColor: C.active }}
      focusVisibleStyle={quietFocusStyle()}
      disabledStyle={{ opacity: 0.42 }}
    >
      <If when={props.icon !== undefined}>
        <PanelIcon name={props.icon ?? 'info'} size={13} color={fg()} />
      </If>
      <Text
        style={{
          fontSize: fontSizes.small,
          lineHeight: 16,
          fontWeight: fontWeights.medium,
          color: fg(),
          numberOfLines: 1,
        }}
      >
        {props.label}
      </Text>
    </BaseButton>
  );
}

export function IconButton(props: {
  icon: PanelIconName;
  label: string;
  disabled?: boolean;
  onPress(): void;
}) {
  return (
    <BaseButton
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      style={{
        width: 26,
        height: 26,
        borderRadius: radius(6),
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
      hoverStyle={{ backgroundColor: C.hover }}
      activeStyle={{ backgroundColor: C.active }}
      focusVisibleStyle={quietFocusStyle()}
      disabledStyle={{ opacity: 0.38 }}
    >
      <PanelIcon name={props.icon} size={14} color={C.secondary} />
    </BaseButton>
  );
}

export function ToggleChip(props: {
  accessibilityLabel: string;
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange(): void;
}) {
  return (
    <BaseButton
      accessibilityLabel={props.accessibilityLabel}
      disabled={props.disabled}
      onPress={props.onChange}
      style={{
        height: 24,
        paddingHorizontal: 9,
        borderRadius: radius(PILL),
        backgroundColor: props.checked ? C.selected : C.card,
        borderWidth: lineWidth(),
        borderColor: props.checked ? C.accent : C.line,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
      hoverStyle={{ backgroundColor: C.hover }}
      activeStyle={{ backgroundColor: C.active }}
      focusVisibleStyle={quietFocusStyle()}
      disabledStyle={{ opacity: 0.45 }}
    >
      <Text
        style={{
          fontSize: fontSizes.caption,
          lineHeight: 15,
          fontWeight: fontWeights.medium,
          color: props.checked ? C.accent : C.muted,
        }}
      >
        {props.label}
      </Text>
    </BaseButton>
  );
}

export function StatusPill(props: {
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  label: string;
}) {
  const fg = () =>
    props.tone === 'success'
      ? C.success
      : props.tone === 'warning'
        ? C.warning
        : props.tone === 'danger'
          ? C.danger
          : C.muted;
  const bg = () =>
    props.tone === 'success'
      ? C.successFill
      : props.tone === 'warning'
        ? C.warningFill
        : props.tone === 'danger'
          ? C.dangerFill
          : C.card;

  return (
    <View
      style={{
        height: 22,
        paddingHorizontal: 8,
        borderRadius: radius(PILL),
        backgroundColor: bg(),
        borderWidth: lineWidth(),
        borderColor: fg(),
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        flexShrink: 0,
      }}
    >
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: radius(PILL),
          backgroundColor: fg(),
        }}
      />
      <Text
        style={{
          fontSize: fontSizes.caption,
          lineHeight: 14,
          fontWeight: fontWeights.medium,
          color: fg(),
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

export function InlineCallout(props: {
  tone: 'info' | 'warning' | 'danger';
  message: string;
  actionLabel?: string;
  actionDisabled?: boolean;
  onAction?: () => void;
  dismissLabel?: string;
  onDismiss?: () => void;
}) {
  const color = () =>
    props.tone === 'danger' ? C.danger : props.tone === 'warning' ? C.warning : C.secondary;
  const bg = () =>
    props.tone === 'danger'
      ? C.dangerFill
      : props.tone === 'warning'
        ? C.warningFill
        : C.card;
  const border = () =>
    props.tone === 'danger' ? C.danger : props.tone === 'warning' ? C.warning : C.line;

  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: radius(8),
        backgroundColor: bg(),
        borderWidth: lineWidth(),
        borderColor: border(),
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
      }}
    >
      <View style={{ flex: 1, minWidth: 160, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <PanelIcon
          name={props.tone === 'danger' ? 'statusError' : 'info'}
          size={14}
          color={color()}
        />
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: fontSizes.small,
            lineHeight: 17,
            color: color(),
          }}
        >
          {props.message}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 }}>
        <If when={Boolean(props.actionLabel && props.onAction)}>
          <ActionButton
            label={props.actionLabel ?? ''}
            tone={props.tone === 'warning' ? 'primary' : 'default'}
            disabled={props.actionDisabled}
            onPress={() => props.onAction?.()}
          />
        </If>
        <If when={Boolean(props.dismissLabel && props.onDismiss)}>
          <IconButton
            icon="close"
            label={props.dismissLabel ?? 'Dismiss'}
            onPress={() => props.onDismiss?.()}
          />
        </If>
      </View>
    </View>
  );
}

export function SectionCard(props: {
  title?: string;
  trailing?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <View style={{ gap: 8 }}>
      <If when={Boolean(props.title || props.trailing)}>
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
              fontSize: fontSizes.secondary,
              lineHeight: 18,
              fontWeight: fontWeights.semibold,
              color: C.text,
            }}
          >
            {props.title ?? ''}
          </Text>
          {props.trailing}
        </View>
      </If>
      <View
        style={{
          padding: 12,
          borderRadius: radius(10),
          backgroundColor: C.card,
          borderWidth: lineWidth(),
          borderColor: C.lineSoft,
          gap: 10,
        }}
      >
        {props.children}
      </View>
    </View>
  );
}
