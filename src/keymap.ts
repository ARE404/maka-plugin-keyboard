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

// Exact limits and constants enforced by Apache Maka PR #7673 & PR #7724:
// - packages/plugin-sdk/src/workbench.ts
// - products/maka/desktop-shell/src/key_mapping.rs
// - products/maka/desktop-shell/src/key_mapping/state_machine.rs
// - products/maka/desktop-shell/src/leases.rs
// - products/maka/workbench/app/desktopLeaseHost.ts
export const MAX_RULES = 64;
export const CHORD_COUNT = 16;
export const MAX_APP_CONDITIONS_PER_RULE = 32;
export const MAX_BUNDLE_ID_LEN = 255;
export const DEFAULT_ALONE_TIMEOUT_MS = 250;
export const MIN_ALONE_TIMEOUT_MS = 50;
export const MAX_ALONE_TIMEOUT_MS = 2000;

export const MAX_SUMMARY_BYTES = 256;
export const MAX_DETAILS_COUNT = 8;
export const MAX_DETAIL_BYTES = 160;
export const MAX_SCOPE_DIGEST_BYTES = 128;

// 4-bit generic modifier mask from packages/plugin-sdk/src/workbench.ts
export const MOD_SHIFT = 1;
export const MOD_CONTROL = 2;
export const MOD_OPTION = 4;
export const MOD_COMMAND = 8;
export const MOD_HYPER = MOD_SHIFT | MOD_CONTROL | MOD_OPTION | MOD_COMMAND;
export const MAX_MODIFIERS = 15;

// Carbon virtual key codes for CapsLock & independent left/right modifiers (#7724)
export const KEY_ESCAPE = 0x35; // 53
export const KEY_RIGHT_COMMAND = 0x36; // 54
export const KEY_LEFT_COMMAND = 0x37; // 55
export const KEY_LEFT_SHIFT = 0x38; // 56
export const KEY_CAPS_LOCK = 0x39; // 57
export const KEY_LEFT_OPTION = 0x3a; // 58
export const KEY_LEFT_CONTROL = 0x3b; // 59
export const KEY_RIGHT_SHIFT = 0x3c; // 60
export const KEY_RIGHT_OPTION = 0x3d; // 61
export const KEY_RIGHT_CONTROL = 0x3e; // 62

// Side-specific modifier bitmask matching state_machine.rs
const SIDE_LEFT_SHIFT = 1 << 0;
const SIDE_RIGHT_SHIFT = 1 << 1;
const SIDE_LEFT_CONTROL = 1 << 2;
const SIDE_RIGHT_CONTROL = 1 << 3;
const SIDE_LEFT_OPTION = 1 << 4;
const SIDE_RIGHT_OPTION = 1 << 5;
const SIDE_LEFT_COMMAND = 1 << 6;
const SIDE_RIGHT_COMMAND = 1 << 7;

export type KeyCategory = 'modifiers' | 'letters' | 'digits' | 'editing' | 'arrows' | 'function';

export interface SupportedKeySpec {
  readonly code: number;
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly category: KeyCategory;
  readonly aliases: readonly string[];
}

/**
 * Exact wire mirror of UiKeyMappingAppCondition (#7724).
 */
export interface KeyMappingAppCondition {
  readonly frontmostApplicationIf?: readonly string[];
  readonly frontmostApplicationUnless?: readonly string[];
}

/**
 * Exact wire mirror of UiKeyMappingRule (#7724).
 */
export interface KeyMappingRule extends KeyMappingAppCondition {
  readonly fromKey: number;
  readonly fromModifiers: number;
  readonly toKey: number;
  readonly toModifiers: number;
}

/**
 * Exact wire mirror of UiKeyMappingModifierRemap (#7724).
 */
export interface KeyMappingModifierRemap extends KeyMappingAppCondition {
  readonly fromKey: number;
  readonly toKey: number;
}

/**
 * Exact wire mirror of UiKeyMappingKeyAction (#7724).
 */
export interface KeyMappingKeyAction {
  readonly key: number;
  readonly modifiers?: number;
}

/**
 * Exact wire mirror of UiKeyMappingTapHoldRule (#7724).
 */
export interface KeyMappingTapHoldRule extends KeyMappingAppCondition {
  readonly fromKey: number;
  readonly toIfAlone?: KeyMappingKeyAction;
  readonly toWhileHeld?: number;
  readonly toWhileHeldKeys?: readonly number[];
  readonly aloneTimeoutMs?: number;
}

export interface ChordRuleSpec extends KeyMappingRule {
  readonly kind: 'chord';
}

export interface ModifierRemapSpec extends KeyMappingModifierRemap {
  readonly kind: 'modifier';
}

export interface TapHoldRuleSpec extends KeyMappingTapHoldRule {
  readonly kind: 'tapHold';
}

export type RuleSpec = ChordRuleSpec | ModifierRemapSpec | TapHoldRuleSpec;
export type RuleInput = RuleSpec | KeyMappingRule;
export type RuleKind = RuleSpec['kind'];

export type StoredRule = RuleSpec & {
  readonly id: string;
  readonly enabled: boolean;
};

export interface StoredState {
  readonly version: 3;
  readonly rules: StoredRule[];
}

export interface CommonAppBundle {
  readonly bundleId: string;
  readonly name: string;
}

export interface KeyPreset {
  readonly id: string;
  readonly group: 'karabiner' | 'shortcuts';
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly rules: readonly RuleSpec[];
}

export interface LeaseRequestPayload {
  readonly capability: 'keyMapping';
  readonly summary: string;
  readonly details: readonly string[];
  readonly scopeDigest: string;
}

export interface CompiledKeyMappingPayload {
  readonly rules: readonly KeyMappingRule[];
  readonly modifierRemaps: readonly KeyMappingModifierRemap[];
  readonly tapHoldRules: readonly KeyMappingTapHoldRule[];
  readonly totalCount: number;
}

export type CompileRuleErrorCode =
  | 'empty'
  | 'tooMany'
  | 'unsupportedFromKey'
  | 'unsupportedToKey'
  | 'modifierKeyInChord'
  | 'invalidModifierFromKey'
  | 'capsLockAsTarget'
  | 'invalidFromModifiers'
  | 'invalidToModifiers'
  | 'invalidHeldModifiers'
  | 'duplicateHeldKey'
  | 'invalidAloneKey'
  | 'invalidAloneModifiers'
  | 'invalidAloneTimeout'
  | 'selfLoop'
  | 'duplicateChord'
  | 'duplicateRule'
  | 'conflictingRule'
  | 'tooManyAppConditions'
  | 'invalidBundleId';

export type CompileRulesResult =
  | ({ readonly ok: true } & CompiledKeyMappingPayload)
  | {
      readonly ok: false;
      readonly code: CompileRuleErrorCode;
      readonly ruleIndex?: number;
      readonly message: string;
    };

export interface ParsedEquationResult {
  readonly ok: true;
  readonly rule: ChordRuleSpec | ModifierRemapSpec;
}

export interface ParsedEquationError {
  readonly ok: false;
  readonly reason: 'format' | 'unsupportedKey' | 'unknownToken' | 'missingKey' | 'selfLoop';
  readonly token?: string;
}

/**
 * Exact 71 macOS Carbon virtual key codes (HIToolbox/Events.h) accepted by
 * products/maka/desktop-shell/src/key_mapping.rs::is_supported_key (#7724).
 */
export const SUPPORTED_KEYS: readonly SupportedKeySpec[] = [
  // Caps Lock & Independent Modifiers (9)
  {
    code: KEY_CAPS_LOCK,
    id: 'caps_lock',
    label: 'Caps Lock',
    shortLabel: '⇪',
    category: 'modifiers',
    aliases: ['capslock', 'caps', 'caps_lock', 'caps-lock', '⇪'],
  },
  {
    code: KEY_LEFT_CONTROL,
    id: 'left_control',
    label: 'Left Ctrl',
    shortLabel: 'L⌃',
    category: 'modifiers',
    aliases: ['lctrl', 'leftctrl', 'left_ctrl', 'left-ctrl', 'leftcontrol', 'left_control', 'left-control'],
  },
  {
    code: KEY_RIGHT_CONTROL,
    id: 'right_control',
    label: 'Right Ctrl',
    shortLabel: 'R⌃',
    category: 'modifiers',
    aliases: ['rctrl', 'rightctrl', 'right_ctrl', 'right-ctrl', 'rightcontrol', 'right_control', 'right-control'],
  },
  {
    code: KEY_LEFT_OPTION,
    id: 'left_option',
    label: 'Left Option',
    shortLabel: 'L⌥',
    category: 'modifiers',
    aliases: ['lopt', 'lalt', 'leftopt', 'leftalt', 'left_option', 'left-option', 'leftoption'],
  },
  {
    code: KEY_RIGHT_OPTION,
    id: 'right_option',
    label: 'Right Option',
    shortLabel: 'R⌥',
    category: 'modifiers',
    aliases: ['ropt', 'ralt', 'rightopt', 'rightalt', 'right_option', 'right-option', 'rightoption'],
  },
  {
    code: KEY_LEFT_SHIFT,
    id: 'left_shift',
    label: 'Left Shift',
    shortLabel: 'L⇧',
    category: 'modifiers',
    aliases: ['lshift', 'leftshift', 'left_shift', 'left-shift'],
  },
  {
    code: KEY_RIGHT_SHIFT,
    id: 'right_shift',
    label: 'Right Shift',
    shortLabel: 'R⇧',
    category: 'modifiers',
    aliases: ['rshift', 'rightshift', 'right_shift', 'right-shift'],
  },
  {
    code: KEY_LEFT_COMMAND,
    id: 'left_command',
    label: 'Left Cmd',
    shortLabel: 'L⌘',
    category: 'modifiers',
    aliases: ['lcmd', 'leftcmd', 'left_cmd', 'left-cmd', 'leftcommand', 'left_command', 'left-command'],
  },
  {
    code: KEY_RIGHT_COMMAND,
    id: 'right_command',
    label: 'Right Cmd',
    shortLabel: 'R⌘',
    category: 'modifiers',
    aliases: ['rcmd', 'rightcmd', 'right_cmd', 'right-cmd', 'rightcommand', 'right_command', 'right-command'],
  },

  // Letters A-Z (26)
  { code: 0x00, id: 'a', label: 'A', shortLabel: 'A', category: 'letters', aliases: ['a'] },
  { code: 0x0b, id: 'b', label: 'B', shortLabel: 'B', category: 'letters', aliases: ['b'] },
  { code: 0x08, id: 'c', label: 'C', shortLabel: 'C', category: 'letters', aliases: ['c'] },
  { code: 0x02, id: 'd', label: 'D', shortLabel: 'D', category: 'letters', aliases: ['d'] },
  { code: 0x0e, id: 'e', label: 'E', shortLabel: 'E', category: 'letters', aliases: ['e'] },
  { code: 0x03, id: 'f', label: 'F', shortLabel: 'F', category: 'letters', aliases: ['f'] },
  { code: 0x05, id: 'g', label: 'G', shortLabel: 'G', category: 'letters', aliases: ['g'] },
  { code: 0x04, id: 'h', label: 'H', shortLabel: 'H', category: 'letters', aliases: ['h'] },
  { code: 0x22, id: 'i', label: 'I', shortLabel: 'I', category: 'letters', aliases: ['i'] },
  { code: 0x26, id: 'j', label: 'J', shortLabel: 'J', category: 'letters', aliases: ['j'] },
  { code: 0x28, id: 'k', label: 'K', shortLabel: 'K', category: 'letters', aliases: ['k'] },
  { code: 0x25, id: 'l', label: 'L', shortLabel: 'L', category: 'letters', aliases: ['l'] },
  { code: 0x2e, id: 'm', label: 'M', shortLabel: 'M', category: 'letters', aliases: ['m'] },
  { code: 0x2d, id: 'n', label: 'N', shortLabel: 'N', category: 'letters', aliases: ['n'] },
  { code: 0x1f, id: 'o', label: 'O', shortLabel: 'O', category: 'letters', aliases: ['o'] },
  { code: 0x23, id: 'p', label: 'P', shortLabel: 'P', category: 'letters', aliases: ['p'] },
  { code: 0x0c, id: 'q', label: 'Q', shortLabel: 'Q', category: 'letters', aliases: ['q'] },
  { code: 0x0f, id: 'r', label: 'R', shortLabel: 'R', category: 'letters', aliases: ['r'] },
  { code: 0x01, id: 's', label: 'S', shortLabel: 'S', category: 'letters', aliases: ['s'] },
  { code: 0x11, id: 't', label: 'T', shortLabel: 'T', category: 'letters', aliases: ['t'] },
  { code: 0x20, id: 'u', label: 'U', shortLabel: 'U', category: 'letters', aliases: ['u'] },
  { code: 0x09, id: 'v', label: 'V', shortLabel: 'V', category: 'letters', aliases: ['v'] },
  { code: 0x0d, id: 'w', label: 'W', shortLabel: 'W', category: 'letters', aliases: ['w'] },
  { code: 0x07, id: 'x', label: 'X', shortLabel: 'X', category: 'letters', aliases: ['x'] },
  { code: 0x10, id: 'y', label: 'Y', shortLabel: 'Y', category: 'letters', aliases: ['y'] },
  { code: 0x06, id: 'z', label: 'Z', shortLabel: 'Z', category: 'letters', aliases: ['z'] },

  // Digits 0-9 (10)
  { code: 0x1d, id: '0', label: '0', shortLabel: '0', category: 'digits', aliases: ['0'] },
  { code: 0x12, id: '1', label: '1', shortLabel: '1', category: 'digits', aliases: ['1'] },
  { code: 0x13, id: '2', label: '2', shortLabel: '2', category: 'digits', aliases: ['2'] },
  { code: 0x14, id: '3', label: '3', shortLabel: '3', category: 'digits', aliases: ['3'] },
  { code: 0x15, id: '4', label: '4', shortLabel: '4', category: 'digits', aliases: ['4'] },
  { code: 0x17, id: '5', label: '5', shortLabel: '5', category: 'digits', aliases: ['5'] },
  { code: 0x16, id: '6', label: '6', shortLabel: '6', category: 'digits', aliases: ['6'] },
  { code: 0x1a, id: '7', label: '7', shortLabel: '7', category: 'digits', aliases: ['7'] },
  { code: 0x1c, id: '8', label: '8', shortLabel: '8', category: 'digits', aliases: ['8'] },
  { code: 0x19, id: '9', label: '9', shortLabel: '9', category: 'digits', aliases: ['9'] },

  // Control, Editing & Navigation (10)
  {
    code: 0x24,
    id: 'return',
    label: 'Return',
    shortLabel: '↩',
    category: 'editing',
    aliases: ['return', 'enter', 'ret', 'cr'],
  },
  {
    code: 0x30,
    id: 'tab',
    label: 'Tab',
    shortLabel: '⇥',
    category: 'editing',
    aliases: ['tab'],
  },
  {
    code: 0x31,
    id: 'space',
    label: 'Space',
    shortLabel: 'Space',
    category: 'editing',
    aliases: ['space', 'spc', 'spacebar'],
  },
  {
    code: 0x33,
    id: 'delete',
    label: 'Delete',
    shortLabel: '⌫',
    category: 'editing',
    aliases: ['delete', 'backspace', 'del', 'bs'],
  },
  {
    code: KEY_ESCAPE,
    id: 'escape',
    label: 'Escape',
    shortLabel: '⎋',
    category: 'editing',
    aliases: ['escape', 'esc'],
  },
  {
    code: 0x73,
    id: 'home',
    label: 'Home',
    shortLabel: '↖',
    category: 'editing',
    aliases: ['home'],
  },
  {
    code: 0x77,
    id: 'end',
    label: 'End',
    shortLabel: '↘',
    category: 'editing',
    aliases: ['end'],
  },
  {
    code: 0x74,
    id: 'page_up',
    label: 'Page Up',
    shortLabel: '⇞',
    category: 'editing',
    aliases: ['pageup', 'page_up', 'page-up', 'pgup'],
  },
  {
    code: 0x79,
    id: 'page_down',
    label: 'Page Down',
    shortLabel: '⇟',
    category: 'editing',
    aliases: ['pagedown', 'page_down', 'page-down', 'pgdn', 'pgdown'],
  },
  {
    code: 0x75,
    id: 'forward_delete',
    label: 'Fwd Del',
    shortLabel: '⌦',
    category: 'editing',
    aliases: ['forwarddelete', 'forward_delete', 'forward-delete', 'fwddelete', 'fwddel'],
  },

  // Arrow keys (4)
  {
    code: 0x7b,
    id: 'left',
    label: 'Left',
    shortLabel: '←',
    category: 'arrows',
    aliases: ['left', 'leftarrow', 'arrowleft'],
  },
  {
    code: 0x7c,
    id: 'right',
    label: 'Right',
    shortLabel: '→',
    category: 'arrows',
    aliases: ['right', 'rightarrow', 'arrowright'],
  },
  {
    code: 0x7d,
    id: 'down',
    label: 'Down',
    shortLabel: '↓',
    category: 'arrows',
    aliases: ['down', 'downarrow', 'arrowdown'],
  },
  {
    code: 0x7e,
    id: 'up',
    label: 'Up',
    shortLabel: '↑',
    category: 'arrows',
    aliases: ['up', 'uparrow', 'arrowup'],
  },

  // Function keys F1-F12 (12)
  { code: 0x7a, id: 'f1', label: 'F1', shortLabel: 'F1', category: 'function', aliases: ['f1'] },
  { code: 0x78, id: 'f2', label: 'F2', shortLabel: 'F2', category: 'function', aliases: ['f2'] },
  { code: 0x63, id: 'f3', label: 'F3', shortLabel: 'F3', category: 'function', aliases: ['f3'] },
  { code: 0x76, id: 'f4', label: 'F4', shortLabel: 'F4', category: 'function', aliases: ['f4'] },
  { code: 0x60, id: 'f5', label: 'F5', shortLabel: 'F5', category: 'function', aliases: ['f5'] },
  { code: 0x61, id: 'f6', label: 'F6', shortLabel: 'F6', category: 'function', aliases: ['f6'] },
  { code: 0x62, id: 'f7', label: 'F7', shortLabel: 'F7', category: 'function', aliases: ['f7'] },
  { code: 0x64, id: 'f8', label: 'F8', shortLabel: 'F8', category: 'function', aliases: ['f8'] },
  { code: 0x65, id: 'f9', label: 'F9', shortLabel: 'F9', category: 'function', aliases: ['f9'] },
  { code: 0x6d, id: 'f10', label: 'F10', shortLabel: 'F10', category: 'function', aliases: ['f10'] },
  { code: 0x67, id: 'f11', label: 'F11', shortLabel: 'F11', category: 'function', aliases: ['f11'] },
  { code: 0x6f, id: 'f12', label: 'F12', shortLabel: 'F12', category: 'function', aliases: ['f12'] },
] as const;

export const INDEPENDENT_MODIFIER_KEYS: readonly SupportedKeySpec[] = SUPPORTED_KEYS.filter(
  (k) => k.category === 'modifiers' && k.code !== KEY_CAPS_LOCK,
);

export const MODIFIER_AND_CAPSLOCK_KEYS: readonly SupportedKeySpec[] = SUPPORTED_KEYS.filter(
  (k) => k.category === 'modifiers',
);

export const REGULAR_KEYS: readonly SupportedKeySpec[] = SUPPORTED_KEYS.filter(
  (k) => k.category !== 'modifiers',
);

const KEY_BY_CODE = new Map<number, SupportedKeySpec>(
  SUPPORTED_KEYS.map((item) => [item.code, item]),
);

const KEY_BY_ALIAS = new Map<string, SupportedKeySpec>();
for (const spec of SUPPORTED_KEYS) {
  const registerAlias = (raw: string) => {
    const normalized = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (normalized) KEY_BY_ALIAS.set(normalized, spec);
  };
  registerAlias(spec.label);
  registerAlias(spec.id);
  for (const alias of spec.aliases) {
    registerAlias(alias);
    if (alias.includes('_') || alias.includes('-')) {
      registerAlias(alias.replace(/[_-]+/g, ' '));
    }
  }
}

const MODIFIER_ALIASES: Record<string, number> = {
  shift: MOD_SHIFT,
  shft: MOD_SHIFT,
  '⇧': MOD_SHIFT,
  ctrl: MOD_CONTROL,
  control: MOD_CONTROL,
  ctl: MOD_CONTROL,
  '⌃': MOD_CONTROL,
  opt: MOD_OPTION,
  option: MOD_OPTION,
  alt: MOD_OPTION,
  '⌥': MOD_OPTION,
  cmd: MOD_COMMAND,
  command: MOD_COMMAND,
  meta: MOD_COMMAND,
  super: MOD_COMMAND,
  '⌘': MOD_COMMAND,
  hyper: MOD_HYPER,
};

const KNOWN_UNSUPPORTED_KEYS = new Set<string>([
  'fn',
  'function',
  'insert',
  'f13',
  'f14',
  'f15',
  'f16',
  'f17',
  'f18',
  'f19',
  'f20',
  'volumeup',
  'volumedown',
  'mute',
]);

export const MODIFIER_OPTIONS = [
  { bit: MOD_CONTROL, name: 'Ctrl', symbol: '⌃' },
  { bit: MOD_OPTION, name: 'Option', symbol: '⌥' },
  { bit: MOD_SHIFT, name: 'Shift', symbol: '⇧' },
  { bit: MOD_COMMAND, name: 'Cmd', symbol: '⌘' },
] as const;

export const COMMON_APP_BUNDLES: readonly CommonAppBundle[] = [
  { bundleId: 'com.apple.Terminal', name: 'Terminal' },
  { bundleId: 'com.googlecode.iterm2', name: 'iTerm2' },
  { bundleId: 'com.mitchellh.ghostty', name: 'Ghostty' },
  { bundleId: 'com.microsoft.VSCode', name: 'VS Code' },
  { bundleId: 'com.todesktop.230313mzl4w4u92', name: 'Cursor' },
  { bundleId: 'com.apple.dt.Xcode', name: 'Xcode' },
  { bundleId: 'com.apple.Safari', name: 'Safari' },
  { bundleId: 'com.google.Chrome', name: 'Chrome' },
  { bundleId: 'dev.warp.Warp-Stable', name: 'Warp' },
] as const;

const APP_NAME_BY_BUNDLE = new Map<string, string>(
  COMMON_APP_BUNDLES.map((item) => [item.bundleId.toLowerCase(), item.name]),
);

export const KEY_PRESETS: readonly KeyPreset[] = [
  // Karabiner-style v2 presets
  {
    id: 'capslock-esc-ctrl',
    group: 'karabiner',
    titleKey: 'Caps Lock: Tap Esc / Hold Left Ctrl',
    descriptionKey: 'Tap Caps Lock for Escape; hold it as Left Control for shortcuts.',
    rules: [
      {
        kind: 'tapHold',
        fromKey: KEY_CAPS_LOCK,
        toIfAlone: { key: KEY_ESCAPE },
        toWhileHeldKeys: [KEY_LEFT_CONTROL],
        aloneTimeoutMs: DEFAULT_ALONE_TIMEOUT_MS,
      },
    ],
  },
  {
    id: 'capslock-esc-hyper',
    group: 'karabiner',
    titleKey: 'Caps Lock: Tap Esc / Hold Hyper',
    descriptionKey: 'Tap Caps Lock for Escape; hold it as Hyper (Ctrl+Option+Shift+Cmd).',
    rules: [
      {
        kind: 'tapHold',
        fromKey: KEY_CAPS_LOCK,
        toIfAlone: { key: KEY_ESCAPE },
        toWhileHeld: MOD_HYPER,
        aloneTimeoutMs: DEFAULT_ALONE_TIMEOUT_MS,
      },
    ],
  },
  {
    id: 'capslock-to-ctrl',
    group: 'karabiner',
    titleKey: 'Caps Lock → Left Ctrl',
    descriptionKey: 'Remap Caps Lock directly to Left Control everywhere.',
    rules: [
      {
        kind: 'modifier',
        fromKey: KEY_CAPS_LOCK,
        toKey: KEY_LEFT_CONTROL,
      },
    ],
  },
  {
    id: 'rcmd-to-ropt',
    group: 'karabiner',
    titleKey: 'Right Cmd → Right Option',
    descriptionKey: 'Turn Right Command into an independent Right Option key.',
    rules: [
      {
        kind: 'modifier',
        fromKey: KEY_RIGHT_COMMAND,
        toKey: KEY_RIGHT_OPTION,
      },
    ],
  },

  // Classic chord presets (v0.3.0 preserved)
  {
    id: 'vim-arrows',
    group: 'shortcuts',
    titleKey: 'Vim Arrows (Ctrl+H/J/K/L)',
    descriptionKey: 'Map Ctrl+H/J/K/L to Left, Down, Up, and Right arrow keys.',
    rules: [
      { kind: 'chord', fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: 0x7b, toModifiers: 0 },
      { kind: 'chord', fromKey: 0x26, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0 },
      { kind: 'chord', fromKey: 0x28, fromModifiers: MOD_CONTROL, toKey: 0x7e, toModifiers: 0 },
      { kind: 'chord', fromKey: 0x25, fromModifiers: MOD_CONTROL, toKey: 0x7c, toModifiers: 0 },
    ],
  },
  {
    id: 'emacs-arrows',
    group: 'shortcuts',
    titleKey: 'Emacs Navigation (Ctrl+P/N/B/F)',
    descriptionKey: 'Map Ctrl+P/N/B/F to Up, Down, Left, and Right arrow keys.',
    rules: [
      { kind: 'chord', fromKey: 0x23, fromModifiers: MOD_CONTROL, toKey: 0x7e, toModifiers: 0 },
      { kind: 'chord', fromKey: 0x2d, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0 },
      { kind: 'chord', fromKey: 0x0b, fromModifiers: MOD_CONTROL, toKey: 0x7b, toModifiers: 0 },
      { kind: 'chord', fromKey: 0x03, fromModifiers: MOD_CONTROL, toKey: 0x7c, toModifiers: 0 },
    ],
  },
  {
    id: 'quick-escape',
    group: 'shortcuts',
    titleKey: 'Quick Escape (Ctrl+G → Esc)',
    descriptionKey: 'Trigger Escape from the home row with Ctrl+G.',
    rules: [
      { kind: 'chord', fromKey: 0x05, fromModifiers: MOD_CONTROL, toKey: KEY_ESCAPE, toModifiers: 0 },
    ],
  },
  {
    id: 'windows-editing',
    group: 'shortcuts',
    titleKey: 'Windows Editing (Ctrl+C/V/X/Z → Cmd)',
    descriptionKey: 'Map Ctrl+C, Ctrl+V, Ctrl+X, and Ctrl+Z to Command shortcuts.',
    rules: [
      { kind: 'chord', fromKey: 0x08, fromModifiers: MOD_CONTROL, toKey: 0x08, toModifiers: MOD_COMMAND },
      { kind: 'chord', fromKey: 0x09, fromModifiers: MOD_CONTROL, toKey: 0x09, toModifiers: MOD_COMMAND },
      { kind: 'chord', fromKey: 0x07, fromModifiers: MOD_CONTROL, toKey: 0x07, toModifiers: MOD_COMMAND },
      { kind: 'chord', fromKey: 0x06, fromModifiers: MOD_CONTROL, toKey: 0x06, toModifiers: MOD_COMMAND },
    ],
  },
  {
    id: 'terminal-edit',
    group: 'shortcuts',
    titleKey: 'Terminal Edit (Ctrl+H → Delete, Ctrl+M → Return)',
    descriptionKey: 'Use classic Ctrl+H for Delete and Ctrl+M for Return everywhere.',
    rules: [
      { kind: 'chord', fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: 0x33, toModifiers: 0 },
      { kind: 'chord', fromKey: 0x2e, fromModifiers: MOD_CONTROL, toKey: 0x24, toModifiers: 0 },
    ],
  },
];

export function sideMaskForKey(code: number): number {
  switch (code) {
    case KEY_LEFT_SHIFT:
      return SIDE_LEFT_SHIFT;
    case KEY_RIGHT_SHIFT:
      return SIDE_RIGHT_SHIFT;
    case KEY_LEFT_CONTROL:
      return SIDE_LEFT_CONTROL;
    case KEY_RIGHT_CONTROL:
      return SIDE_RIGHT_CONTROL;
    case KEY_LEFT_OPTION:
      return SIDE_LEFT_OPTION;
    case KEY_RIGHT_OPTION:
      return SIDE_RIGHT_OPTION;
    case KEY_LEFT_COMMAND:
      return SIDE_LEFT_COMMAND;
    case KEY_RIGHT_COMMAND:
      return SIDE_RIGHT_COMMAND;
    default:
      return 0;
  }
}

export function defaultSidesForGeneric(mask: number): number {
  let sides = 0;
  if (mask & MOD_SHIFT) sides |= SIDE_LEFT_SHIFT;
  if (mask & MOD_CONTROL) sides |= SIDE_LEFT_CONTROL;
  if (mask & MOD_OPTION) sides |= SIDE_LEFT_OPTION;
  if (mask & MOD_COMMAND) sides |= SIDE_LEFT_COMMAND;
  return sides;
}

export function isSupportedKey(code: number): boolean {
  return Number.isInteger(code) && KEY_BY_CODE.has(code);
}

export function isModifierKey(code: number): boolean {
  return Number.isInteger(code) && sideMaskForKey(code) !== 0;
}

export function isCapsLockKey(code: number): boolean {
  return code === KEY_CAPS_LOCK;
}

export function isRegularKey(code: number): boolean {
  return isSupportedKey(code) && !isModifierKey(code) && !isCapsLockKey(code);
}

export function getKeySpec(code: number): SupportedKeySpec | undefined {
  return KEY_BY_CODE.get(code);
}

export function isValidModifiers(mask: number): boolean {
  return Number.isInteger(mask) && mask >= 0 && mask <= MAX_MODIFIERS;
}

export function toggleModifier(mask: number, bit: number): number {
  return (mask ^ bit) & MAX_MODIFIERS;
}

export function chordKey(key: number, modifiers: number): string {
  return `${key}:${modifiers}`;
}

export function normalizeRuleInput(input: RuleInput): RuleSpec {
  if ('kind' in input) {
    return input;
  }
  return {
    kind: 'chord',
    fromKey: input.fromKey,
    fromModifiers: input.fromModifiers,
    toKey: input.toKey,
    toModifiers: input.toModifiers,
    ...(input.frontmostApplicationIf ? { frontmostApplicationIf: input.frontmostApplicationIf } : {}),
    ...(input.frontmostApplicationUnless
      ? { frontmostApplicationUnless: input.frontmostApplicationUnless }
      : {}),
  };
}

export function isValidBundleId(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const bytes = utf8Encode(trimmed);
  if (bytes.length === 0 || bytes.length > MAX_BUNDLE_ID_LEN) return false;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    // Reject ASCII control characters (0x00..0x1f, 0x7f) and ASCII whitespace (space, tab, etc.)
    if (b <= 0x20 || b === 0x7f) return false;
  }
  return true;
}

export function normalizeBundleIdList(
  raw: readonly string[] | undefined,
):
  | { readonly ok: true; readonly list: readonly string[] }
  | { readonly ok: false; readonly code: 'tooManyAppConditions' | 'invalidBundleId'; readonly message: string } {
  if (!raw || raw.length === 0) {
    return { ok: true, list: [] };
  }
  if (raw.length > MAX_APP_CONDITIONS_PER_RULE) {
    return {
      ok: false,
      code: 'tooManyAppConditions',
      message: `App condition list cannot exceed ${MAX_APP_CONDITIONS_PER_RULE} bundle IDs.`,
    };
  }
  const normalized: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string' || !isValidBundleId(entry)) {
      return {
        ok: false,
        code: 'invalidBundleId',
        message: `Invalid bundle identifier: ${String(entry)}`,
      };
    }
    normalized.push(entry.trim().toLowerCase());
  }
  normalized.sort();
  const deduped: string[] = [];
  for (const id of normalized) {
    if (deduped.length === 0 || deduped[deduped.length - 1] !== id) {
      deduped.push(id);
    }
  }
  return { ok: true, list: deduped };
}

function normalizeCondition(cond: KeyMappingAppCondition):
  | { readonly ok: true; readonly ifList: readonly string[]; readonly unlessList: readonly string[] }
  | { readonly ok: false; readonly code: 'tooManyAppConditions' | 'invalidBundleId'; readonly message: string } {
  const ifRes = normalizeBundleIdList(cond.frontmostApplicationIf);
  if (!ifRes.ok) return ifRes;
  const unlessRes = normalizeBundleIdList(cond.frontmostApplicationUnless);
  if (!unlessRes.ok) return unlessRes;
  return { ok: true, ifList: ifRes.list, unlessList: unlessRes.list };
}

function conditionKeyFromLists(ifList: readonly string[], unlessList: readonly string[]): string {
  if (ifList.length === 0 && unlessList.length === 0) return '';
  return `if=[${ifList.join(',')}]|unless=[${unlessList.join(',')}]`;
}

export function conditionKeyForRule(cond: KeyMappingAppCondition): string {
  const res = normalizeCondition(cond);
  if (!res.ok) return '__invalid__';
  return conditionKeyFromLists(res.ifList, res.unlessList);
}

function attachCondition<T extends Record<string, unknown>>(
  base: T,
  ifList: readonly string[],
  unlessList: readonly string[],
): T & KeyMappingAppCondition {
  const out: Record<string, unknown> = { ...base };
  if (ifList.length > 0) {
    out.frontmostApplicationIf = [...ifList];
  }
  if (unlessList.length > 0) {
    out.frontmostApplicationUnless = [...unlessList];
  }
  return out as T & KeyMappingAppCondition;
}

export function formatAppDisplayName(bundleId: string): string {
  const known = APP_NAME_BY_BUNDLE.get(bundleId.trim().toLowerCase());
  return known ?? bundleId.trim();
}

export function formatAppConditionSummary(
  cond: KeyMappingAppCondition,
  formatters?: {
    readonly onlyIn?: (apps: string) => string;
    readonly exceptIn?: (apps: string) => string;
  },
): string {
  const parts: string[] = [];
  if (cond.frontmostApplicationIf && cond.frontmostApplicationIf.length > 0) {
    const names = cond.frontmostApplicationIf.map(formatAppDisplayName).join(', ');
    parts.push(formatters?.onlyIn ? formatters.onlyIn(names) : `Only in ${names}`);
  }
  if (cond.frontmostApplicationUnless && cond.frontmostApplicationUnless.length > 0) {
    const names = cond.frontmostApplicationUnless.map(formatAppDisplayName).join(', ');
    parts.push(formatters?.exceptIn ? formatters.exceptIn(names) : `Except ${names}`);
  }
  return parts.join(' · ');
}

export interface RuleFormatLabels {
  readonly tap?: string;
  readonly hold?: string;
  readonly hyper?: string;
  readonly onlyIn?: (apps: string) => string;
  readonly exceptIn?: (apps: string) => string;
}

export function formatModifierMask(
  mask: number,
  style: 'text' | 'symbols' = 'text',
  hyperLabel?: string,
): string {
  if (mask === MOD_HYPER) {
    return style === 'symbols' ? '⌃⌥⇧⌘' : (hyperLabel ?? 'Hyper (Ctrl+Option+Shift+Cmd)');
  }
  const parts: string[] = [];
  if (mask & MOD_CONTROL) parts.push(style === 'symbols' ? '⌃' : 'Ctrl');
  if (mask & MOD_OPTION) parts.push(style === 'symbols' ? '⌥' : 'Option');
  if (mask & MOD_SHIFT) parts.push(style === 'symbols' ? '⇧' : 'Shift');
  if (mask & MOD_COMMAND) parts.push(style === 'symbols' ? '⌘' : 'Cmd');
  return style === 'symbols' ? parts.join('') : parts.join('+');
}

export function formatHeldKeys(keys: readonly number[], style: 'text' | 'symbols' = 'text'): string {
  const sorted = [...keys].sort((a, b) => a - b);
  return sorted
    .map((code) => {
      const spec = getKeySpec(code);
      return spec ? (style === 'symbols' ? spec.shortLabel : spec.label) : `#${code}`;
    })
    .join(style === 'symbols' ? '' : '+');
}

export function formatChord(
  key: number,
  modifiers: number,
  style: 'text' | 'symbols' = 'text',
): string {
  const spec = getKeySpec(key);
  const keyLabel = spec ? (style === 'symbols' ? spec.shortLabel : spec.label) : `#${key}`;
  const parts: string[] = [];
  if (modifiers & MOD_CONTROL) parts.push(style === 'symbols' ? '⌃' : 'Ctrl');
  if (modifiers & MOD_OPTION) parts.push(style === 'symbols' ? '⌥' : 'Option');
  if (modifiers & MOD_SHIFT) parts.push(style === 'symbols' ? '⇧' : 'Shift');
  if (modifiers & MOD_COMMAND) parts.push(style === 'symbols' ? '⌘' : 'Cmd');
  if (style === 'symbols') {
    return `${parts.join('')}${keyLabel}`;
  }
  parts.push(keyLabel);
  return parts.join('+');
}

export function formatRule(
  input: RuleInput,
  style: 'text' | 'symbols' = 'text',
  labels?: RuleFormatLabels,
): string {
  const rule = normalizeRuleInput(input);
  let core: string;
  if (rule.kind === 'chord') {
    core = `${formatChord(rule.fromKey, rule.fromModifiers, style)} → ${formatChord(rule.toKey, rule.toModifiers, style)}`;
  } else if (rule.kind === 'modifier') {
    const fromSpec = getKeySpec(rule.fromKey);
    const toSpec = getKeySpec(rule.toKey);
    const fromLabel = fromSpec ? (style === 'symbols' ? fromSpec.shortLabel : fromSpec.label) : `#${rule.fromKey}`;
    const toLabel = toSpec ? (style === 'symbols' ? toSpec.shortLabel : toSpec.label) : `#${rule.toKey}`;
    core = `${fromLabel} → ${toLabel}`;
  } else {
    const fromSpec = getKeySpec(rule.fromKey);
    const fromLabel = fromSpec ? (style === 'symbols' ? fromSpec.shortLabel : fromSpec.label) : `#${rule.fromKey}`;
    const heldLabel =
      rule.toWhileHeldKeys && rule.toWhileHeldKeys.length > 0
        ? formatHeldKeys(rule.toWhileHeldKeys, style)
        : formatModifierMask(rule.toWhileHeld ?? 0, style, labels?.hyper);
    const tapWord = labels?.tap ?? 'Tap';
    const holdWord = labels?.hold ?? 'Hold';
    const tapPart = rule.toIfAlone
      ? `${tapWord} ${formatChord(rule.toIfAlone.key, rule.toIfAlone.modifiers ?? 0, style)} / `
      : '';
    core = `${fromLabel} → ${tapPart}${holdWord} ${heldLabel}`;
  }
  const appSummary = formatAppConditionSummary(rule, labels);
  return appSummary ? `${core} [${appSummary}]` : core;
}

/**
 * Formats a chord or standalone modifier rule into a round-trippable equation string
 * stripped of app conditions (e.g. "Ctrl+J = PageUp" or "Caps Lock = Left Ctrl").
 */
export function formatRuleEquation(input: RuleInput): string {
  const rule = normalizeRuleInput(input);
  if (rule.kind === 'chord') {
    return `${formatChord(rule.fromKey, rule.fromModifiers, 'text')} = ${formatChord(rule.toKey, rule.toModifiers, 'text')}`;
  }
  if (rule.kind === 'modifier') {
    const fromLabel = getKeySpec(rule.fromKey)?.label ?? `#${rule.fromKey}`;
    const toLabel = getKeySpec(rule.toKey)?.label ?? `#${rule.toKey}`;
    return `${fromLabel} = ${toLabel}`;
  }
  return '';
}

function compileHeldSides(
  toWhileHeld: number | undefined,
  toWhileHeldKeys: readonly number[] | undefined,
):
  | { readonly ok: true; readonly sides: number; readonly normalizedKeys?: readonly number[] }
  | { readonly ok: false; readonly code: 'invalidHeldModifiers' | 'duplicateHeldKey'; readonly message: string } {
  const hasMask = toWhileHeld !== undefined;
  const hasKeys = toWhileHeldKeys !== undefined;
  if (hasMask === hasKeys) {
    return {
      ok: false,
      code: 'invalidHeldModifiers',
      message: 'Tap-hold rule must specify either generic held modifiers or side-specific modifier keys.',
    };
  }
  if (hasMask) {
    if (!Number.isInteger(toWhileHeld) || toWhileHeld! < 1 || toWhileHeld! > MAX_MODIFIERS) {
      return {
        ok: false,
        code: 'invalidHeldModifiers',
        message: `toWhileHeld must be in range 1..15, got ${String(toWhileHeld)}`,
      };
    }
    return { ok: true, sides: defaultSidesForGeneric(toWhileHeld!) };
  }
  const keys = toWhileHeldKeys!;
  if (!Array.isArray(keys) || keys.length === 0 || keys.length > 8) {
    return {
      ok: false,
      code: 'invalidHeldModifiers',
      message: 'toWhileHeldKeys must contain between 1 and 8 independent modifier keys.',
    };
  }
  let sides = 0;
  for (const key of keys) {
    const bit = sideMaskForKey(key);
    if (bit === 0) {
      return {
        ok: false,
        code: 'invalidHeldModifiers',
        message: `Held key ${key} must be an independent left/right modifier key.`,
      };
    }
    if ((sides & bit) !== 0) {
      return {
        ok: false,
        code: 'duplicateHeldKey',
        message: `Duplicate modifier key ${key} in toWhileHeldKeys.`,
      };
    }
    sides |= bit;
  }
  return { ok: true, sides, normalizedKeys: [...keys].sort((a, b) => a - b) };
}

/**
 * Checks whether two rules conflict under #7724 CompiledRuleSet::compile_v2 invariants.
 */
export function rulesConflict(aInput: RuleInput, bInput: RuleInput): boolean {
  const a = normalizeRuleInput(aInput);
  const b = normalizeRuleInput(bInput);
  const condA = conditionKeyForRule(a);
  const condB = conditionKeyForRule(b);
  if (condA !== condB) return false;

  if (a.kind === 'chord' && b.kind === 'chord') {
    return a.fromKey === b.fromKey && a.fromModifiers === b.fromModifiers;
  }
  if (a.kind === 'modifier' && b.kind === 'modifier') {
    return a.fromKey === b.fromKey;
  }
  if (a.kind === 'tapHold' && b.kind === 'tapHold') {
    return a.fromKey === b.fromKey;
  }
  if (a.kind === 'tapHold' && b.kind === 'modifier') {
    return (isModifierKey(a.fromKey) || isCapsLockKey(a.fromKey)) && a.fromKey === b.fromKey;
  }
  if (a.kind === 'modifier' && b.kind === 'tapHold') {
    return (isModifierKey(b.fromKey) || isCapsLockKey(b.fromKey)) && a.fromKey === b.fromKey;
  }
  if (a.kind === 'tapHold' && b.kind === 'chord') {
    return isRegularKey(a.fromKey) && a.fromKey === b.fromKey;
  }
  if (a.kind === 'chord' && b.kind === 'tapHold') {
    return isRegularKey(b.fromKey) && a.fromKey === b.fromKey;
  }
  return false;
}

export function validateSingleRule(
  input: RuleInput,
  existingRules: readonly RuleInput[] = [],
): { readonly ok: true } | { readonly ok: false; readonly code: CompileRuleErrorCode } {
  const rule = normalizeRuleInput(input);
  const cond = normalizeCondition(rule);
  if (!cond.ok) {
    return { ok: false, code: cond.code };
  }

  if (rule.kind === 'chord') {
    if (!isSupportedKey(rule.fromKey)) return { ok: false, code: 'unsupportedFromKey' };
    if (!isSupportedKey(rule.toKey)) return { ok: false, code: 'unsupportedToKey' };
    if (isModifierKey(rule.fromKey) || isCapsLockKey(rule.fromKey)) {
      return { ok: false, code: 'modifierKeyInChord' };
    }
    if (isModifierKey(rule.toKey) || isCapsLockKey(rule.toKey)) {
      return { ok: false, code: 'modifierKeyInChord' };
    }
    if (!isValidModifiers(rule.fromModifiers)) return { ok: false, code: 'invalidFromModifiers' };
    if (!isValidModifiers(rule.toModifiers)) return { ok: false, code: 'invalidToModifiers' };
    if (rule.fromKey === rule.toKey && rule.fromModifiers === rule.toModifiers) {
      return { ok: false, code: 'selfLoop' };
    }
  } else if (rule.kind === 'modifier') {
    if (!isModifierKey(rule.fromKey) && !isCapsLockKey(rule.fromKey)) {
      return { ok: false, code: 'invalidModifierFromKey' };
    }
    if (!isSupportedKey(rule.toKey)) return { ok: false, code: 'unsupportedToKey' };
    if (isCapsLockKey(rule.toKey)) return { ok: false, code: 'capsLockAsTarget' };
    if (rule.fromKey === rule.toKey) return { ok: false, code: 'selfLoop' };
  } else {
    if (!isSupportedKey(rule.fromKey)) return { ok: false, code: 'unsupportedFromKey' };
    const held = compileHeldSides(rule.toWhileHeld, rule.toWhileHeldKeys);
    if (!held.ok) return { ok: false, code: held.code };
    if (rule.toIfAlone !== undefined) {
      if (!isSupportedKey(rule.toIfAlone.key) || !isRegularKey(rule.toIfAlone.key)) {
        return { ok: false, code: 'invalidAloneKey' };
      }
      const aloneMods = rule.toIfAlone.modifiers ?? 0;
      if (!isValidModifiers(aloneMods)) {
        return { ok: false, code: 'invalidAloneModifiers' };
      }
    } else if (sideMaskForKey(rule.fromKey) === held.sides) {
      return { ok: false, code: 'selfLoop' };
    }
    const timeout = rule.aloneTimeoutMs ?? DEFAULT_ALONE_TIMEOUT_MS;
    if (!Number.isInteger(timeout) || timeout < MIN_ALONE_TIMEOUT_MS || timeout > MAX_ALONE_TIMEOUT_MS) {
      return { ok: false, code: 'invalidAloneTimeout' };
    }
  }

  for (const peerInput of existingRules) {
    const peer = normalizeRuleInput(peerInput);
    if (rulesConflict(rule, peer)) {
      if (rule.kind === 'chord' && peer.kind === 'chord') {
        return { ok: false, code: 'duplicateChord' };
      }
      if (rule.kind === peer.kind) {
        return { ok: false, code: 'duplicateRule' };
      }
      return { ok: false, code: 'conflictingRule' };
    }
  }

  return { ok: true };
}

/**
 * Mirrors CompiledRuleSet::compile_v2 in products/maka/desktop-shell/src/key_mapping.rs (#7724).
 */
export function compileActiveRules(inputs: readonly RuleInput[]): CompileRulesResult {
  if (inputs.length === 0) {
    return { ok: false, code: 'empty', message: 'At least one enabled rule is required.' };
  }
  if (inputs.length > MAX_RULES) {
    return {
      ok: false,
      code: 'tooMany',
      message: `At most ${MAX_RULES} rules can be active at once.`,
    };
  }

  const rules: KeyMappingRule[] = [];
  const modifierRemaps: KeyMappingModifierRemap[] = [];
  const tapHoldRules: KeyMappingTapHoldRule[] = [];
  const accepted: RuleSpec[] = [];

  for (let i = 0; i < inputs.length; i++) {
    const spec = normalizeRuleInput(inputs[i]!);
    const cond = normalizeCondition(spec);
    if (!cond.ok) {
      return { ok: false, code: cond.code, ruleIndex: i, message: cond.message };
    }

    const validation = validateSingleRule(spec, accepted);
    if (!validation.ok) {
      return {
        ok: false,
        code: validation.code,
        ruleIndex: i,
        message: `Invalid rule #${i + 1}: ${validation.code}`,
      };
    }

    if (spec.kind === 'chord') {
      const wire = attachCondition(
        {
          fromKey: spec.fromKey,
          fromModifiers: spec.fromModifiers,
          toKey: spec.toKey,
          toModifiers: spec.toModifiers,
        },
        cond.ifList,
        cond.unlessList,
      );
      rules.push(wire);
      accepted.push({ kind: 'chord', ...wire });
    } else if (spec.kind === 'modifier') {
      const wire = attachCondition(
        {
          fromKey: spec.fromKey,
          toKey: spec.toKey,
        },
        cond.ifList,
        cond.unlessList,
      );
      modifierRemaps.push(wire);
      accepted.push({ kind: 'modifier', ...wire });
    } else {
      const held = compileHeldSides(spec.toWhileHeld, spec.toWhileHeldKeys);
      if (!held.ok) {
        return { ok: false, code: held.code, ruleIndex: i, message: held.message };
      }
      const base: Record<string, unknown> = {
        fromKey: spec.fromKey,
      };
      if (spec.toIfAlone !== undefined) {
        const aloneMods = spec.toIfAlone.modifiers ?? 0;
        base.toIfAlone =
          aloneMods > 0 ? { key: spec.toIfAlone.key, modifiers: aloneMods } : { key: spec.toIfAlone.key };
      }
      if (spec.toWhileHeld !== undefined) {
        base.toWhileHeld = spec.toWhileHeld;
      } else if (held.normalizedKeys) {
        base.toWhileHeldKeys = [...held.normalizedKeys];
      }
      if (spec.aloneTimeoutMs !== undefined) {
        base.aloneTimeoutMs = spec.aloneTimeoutMs;
      }
      const wire = attachCondition(base, cond.ifList, cond.unlessList) as KeyMappingTapHoldRule;
      tapHoldRules.push(wire);
      accepted.push({ kind: 'tapHold', ...wire });
    }
  }

  return {
    ok: true,
    rules,
    modifierRemaps,
    tapHoldRules,
    totalCount: rules.length + modifierRemaps.length + tapHoldRules.length,
  };
}

/**
 * Canonical fingerprint of a single rule for preset matching and scope digesting.
 */
export function ruleCanonicalKey(input: RuleInput): string {
  const rule = normalizeRuleInput(input);
  const cond = normalizeCondition(rule);
  const condPart = cond.ok ? conditionKeyFromLists(cond.ifList, cond.unlessList) : '__invalid__';

  if (rule.kind === 'chord') {
    return `c|${rule.fromKey}:${rule.fromModifiers}->${rule.toKey}:${rule.toModifiers}|${condPart}`;
  }
  if (rule.kind === 'modifier') {
    return `m|${rule.fromKey}->${rule.toKey}|${condPart}`;
  }
  const alonePart = rule.toIfAlone
    ? `${rule.toIfAlone.key}:${rule.toIfAlone.modifiers ?? 0}`
    : 'none';
  const heldPart =
    rule.toWhileHeld !== undefined
      ? `mask:${rule.toWhileHeld}`
      : `keys:${[...(rule.toWhileHeldKeys ?? [])].sort((a, b) => a - b).join(',')}`;
  const timeout = rule.aloneTimeoutMs ?? DEFAULT_ALONE_TIMEOUT_MS;
  return `t|${rule.fromKey}|${alonePart}|${heldPart}|${timeout}|${condPart}`;
}

export function isPresetEnabled(preset: KeyPreset, rules: readonly StoredRule[]): boolean {
  if (preset.rules.length === 0) return false;
  const enabledSet = new Set(rules.filter((r) => r.enabled).map((r) => ruleCanonicalKey(r)));
  return preset.rules.every((r) => enabledSet.has(ruleCanonicalKey(r)));
}

function parseChordString(
  raw: string,
):
  | { readonly ok: true; readonly key: number; readonly modifiers: number }
  | ParsedEquationError {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return { ok: false, reason: 'missingKey' };

  // Prefer '+'-delimited segments so multi-word key names ("Page Up", "Fwd Del", "Left Ctrl") stay intact.
  if (cleaned.includes('+')) {
    const segments = cleaned.split('+').map((s) => s.trim().toLowerCase());
    if (segments.some((s) => !s)) {
      return { ok: false, reason: 'format' };
    }
    let modifiers = 0;
    let key: number | null = null;
    for (const seg of segments) {
      const mod = MODIFIER_ALIASES[seg];
      if (mod !== undefined) {
        modifiers |= mod;
        continue;
      }
      if (KNOWN_UNSUPPORTED_KEYS.has(seg)) {
        return { ok: false, reason: 'unsupportedKey', token: seg };
      }
      const spec = KEY_BY_ALIAS.get(seg);
      if (spec !== undefined) {
        if (key !== null) {
          return { ok: false, reason: 'format', token: seg };
        }
        key = spec.code;
        continue;
      }
      return { ok: false, reason: 'unknownToken', token: seg };
    }
    if (key === null) return { ok: false, reason: 'missingKey' };
    return { ok: true, key, modifiers };
  }

  // Without '+': match whole multi-word key names first so "Left Ctrl" never splits into Ctrl+Left.
  const wholeLower = cleaned.toLowerCase();
  if (KNOWN_UNSUPPORTED_KEYS.has(wholeLower)) {
    return { ok: false, reason: 'unsupportedKey', token: wholeLower };
  }
  const wholeSpec = KEY_BY_ALIAS.get(wholeLower);
  if (wholeSpec !== undefined) {
    return { ok: true, key: wholeSpec.code, modifiers: 0 };
  }

  // Fallback for space-separated chords like "ctrl shift j" or "ctrl page up".
  const words = wholeLower.split(' ').filter(Boolean);
  let modifiers = 0;
  let idx = 0;
  while (idx < words.length) {
    const mod = MODIFIER_ALIASES[words[idx]!];
    if (mod === undefined) break;
    modifiers |= mod;
    idx += 1;
  }
  if (idx >= words.length) return { ok: false, reason: 'missingKey' };
  const remainder = words.slice(idx).join(' ');
  if (KNOWN_UNSUPPORTED_KEYS.has(remainder)) {
    return { ok: false, reason: 'unsupportedKey', token: remainder };
  }
  const remainderSpec = KEY_BY_ALIAS.get(remainder);
  if (remainderSpec !== undefined) {
    return { ok: true, key: remainderSpec.code, modifiers };
  }
  return { ok: false, reason: 'unknownToken', token: remainder };
}

export function parseEquation(raw: string): ParsedEquationResult | ParsedEquationError {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(.+?)(?:->|→|=)(.+)$/);
  if (!match) return { ok: false, reason: 'format' };
  const left = parseChordString(match[1]!);
  if (!left.ok) return left;
  const right = parseChordString(match[2]!);
  if (!right.ok) return right;

  const leftIsModOrCaps = isModifierKey(left.key) || isCapsLockKey(left.key);
  const rightIsModOrCaps = isModifierKey(right.key) || isCapsLockKey(right.key);

  if (leftIsModOrCaps) {
    if (left.modifiers !== 0 || right.modifiers !== 0) {
      return { ok: false, reason: 'format' };
    }
    if (isCapsLockKey(right.key)) {
      return { ok: false, reason: 'unsupportedKey', token: 'capslock' };
    }
    if (left.key === right.key) {
      return { ok: false, reason: 'selfLoop' };
    }
    return {
      ok: true,
      rule: {
        kind: 'modifier',
        fromKey: left.key,
        toKey: right.key,
      },
    };
  }

  if (rightIsModOrCaps) {
    return { ok: false, reason: 'format' };
  }

  if (left.key === right.key && left.modifiers === right.modifiers) {
    return { ok: false, reason: 'selfLoop' };
  }
  return {
    ok: true,
    rule: {
      kind: 'chord',
      fromKey: left.key,
      fromModifiers: left.modifiers,
      toKey: right.key,
      toModifiers: right.modifiers,
    },
  };
}

export function afterKeyword(query: string, keywords: readonly string[]): string {
  const trimmed = query.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  for (const kw of keywords) {
    const k = kw.toLowerCase();
    if (lower.startsWith(k) && trimmed.length > kw.length) {
      const next = trimmed[kw.length];
      if (next === ' ' || next === '\t' || next === ':' || next === '：') {
        return trimmed.slice(kw.length + 1).trim();
      }
    }
  }
  return '';
}

// --- Pure-JS UTF-8 & SHA-256 (works identically in QuickJS & Node) ---

export function utf8Encode(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let cp = input.codePointAt(i)!;
    if (cp > 0xffff) i++;
    if (cp <= 0x7f) {
      bytes.push(cp);
    } else if (cp <= 0x7ff) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp <= 0xffff) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

export function utf8ByteLength(input: string): number {
  return utf8Encode(input).length;
}

export function truncateUtf8(input: string, maxBytes: number): string {
  const trimmed = input.trim();
  if (maxBytes <= 0) return '';
  if (utf8ByteLength(trimmed) <= maxBytes) return trimmed;
  const ellipsis = '…';
  const ellipsisBytes = utf8ByteLength(ellipsis);
  const budget = Math.max(0, maxBytes - ellipsisBytes);
  let out = '';
  let used = 0;
  for (const ch of trimmed) {
    const len = utf8ByteLength(ch);
    if (used + len > budget) break;
    out += ch;
    used += len;
  }
  const candidate = out.trimEnd();
  if (candidate.length === 0) {
    let raw = '';
    let rawUsed = 0;
    for (const ch of trimmed) {
      const len = utf8ByteLength(ch);
      if (rawUsed + len > maxBytes) break;
      raw += ch;
      rawUsed += len;
    }
    return raw;
  }
  return candidate + ellipsis;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256Hex(input: string): string {
  const bytes = utf8Encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Deterministic canonical digest over active rules.
 * - Preserves exact v0.3.0 km-v1-<sha256> format when all rules are unconditional chords.
 * - Uses km-v2-<sha256> whenever any v2 feature (modifierRemaps, tapHoldRules, or app conditions)
 *   is present. Always 70 ASCII bytes (<= 128B limit).
 */
export function computeScopeDigest(inputs: readonly RuleInput[]): string {
  const normalized = inputs.map(normalizeRuleInput);
  const isPureV1 = normalized.every(
    (r) =>
      r.kind === 'chord' &&
      (!r.frontmostApplicationIf || r.frontmostApplicationIf.length === 0) &&
      (!r.frontmostApplicationUnless || r.frontmostApplicationUnless.length === 0),
  );

  if (isPureV1) {
    const chords = normalized as ChordRuleSpec[];
    const canonical = [...chords]
      .sort(
        (a, b) =>
          a.fromKey - b.fromKey ||
          a.fromModifiers - b.fromModifiers ||
          a.toKey - b.toKey ||
          a.toModifiers - b.toModifiers,
      )
      .map((r) => `${r.fromKey}:${r.fromModifiers}->${r.toKey}:${r.toModifiers}`)
      .join(';');
    return truncateUtf8(`km-v1-${sha256Hex(canonical)}`, MAX_SCOPE_DIGEST_BYTES);
  }

  const canonical = normalized
    .map((r) => ruleCanonicalKey(r))
    .sort()
    .join(';');
  return truncateUtf8(`km-v2-${sha256Hex(canonical)}`, MAX_SCOPE_DIGEST_BYTES);
}

export interface BuildLeaseRequestOptions {
  readonly summaryText: string;
  readonly formatMoreRules?: (remaining: number) => string;
}

/**
 * Builds a lease request strictly guaranteed to satisfy all #7673 / #7724 byte limits:
 * - summary: non-empty, <= 256 UTF-8 bytes
 * - details: length <= 8, each item non-empty & <= 160 UTF-8 bytes
 * - scopeDigest: deterministic, <= 128 UTF-8 bytes
 */
export function buildLeaseRequest(
  activeRules: readonly RuleInput[],
  options: BuildLeaseRequestOptions,
): LeaseRequestPayload {
  const normalized = activeRules.map(normalizeRuleInput);
  const rawSummary = options.summaryText.trim() || `Remap ${normalized.length} global keyboard rules`;
  const summary = truncateUtf8(rawSummary, MAX_SUMMARY_BYTES);

  const details: string[] = [];
  if (normalized.length <= MAX_DETAILS_COUNT) {
    for (const rule of normalized) {
      const line = truncateUtf8(formatRule(rule), MAX_DETAIL_BYTES);
      if (line) details.push(line);
    }
  } else {
    const visibleCount = MAX_DETAILS_COUNT - 1;
    for (let i = 0; i < visibleCount; i++) {
      const line = truncateUtf8(formatRule(normalized[i]!), MAX_DETAIL_BYTES);
      if (line) details.push(line);
    }
    const remaining = normalized.length - visibleCount;
    const moreText = options.formatMoreRules
      ? options.formatMoreRules(remaining)
      : `+${remaining} more rules`;
    const truncatedMore = truncateUtf8(moreText.trim() || `+${remaining} more`, MAX_DETAIL_BYTES);
    if (truncatedMore) details.push(truncatedMore);
  }

  return {
    capability: 'keyMapping',
    summary,
    details,
    scopeDigest: computeScopeDigest(normalized),
  };
}

let idCounter = 0;

export function generateRuleId(): string {
  idCounter += 1;
  return `km-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function parseConditionFields(record: Record<string, unknown>): KeyMappingAppCondition {
  const out: { frontmostApplicationIf?: readonly string[]; frontmostApplicationUnless?: readonly string[] } = {};
  if (Array.isArray(record.frontmostApplicationIf)) {
    const res = normalizeBundleIdList(record.frontmostApplicationIf as string[]);
    if (res.ok && res.list.length > 0) out.frontmostApplicationIf = res.list;
  }
  if (Array.isArray(record.frontmostApplicationUnless)) {
    const res = normalizeBundleIdList(record.frontmostApplicationUnless as string[]);
    if (res.ok && res.list.length > 0) out.frontmostApplicationUnless = res.list;
  }
  return out;
}

function parseStoredRuleEntry(entry: Record<string, unknown>): RuleSpec | null {
  const kind = entry.kind === 'modifier' || entry.kind === 'tapHold' || entry.kind === 'chord'
    ? entry.kind
    : 'chord';
  const cond = parseConditionFields(entry);

  if (kind === 'chord') {
    const fromKey = typeof entry.fromKey === 'number' ? entry.fromKey : -1;
    const fromModifiers = typeof entry.fromModifiers === 'number' ? entry.fromModifiers : -1;
    const toKey = typeof entry.toKey === 'number' ? entry.toKey : -1;
    const toModifiers = typeof entry.toModifiers === 'number' ? entry.toModifiers : -1;
    const spec: ChordRuleSpec = { kind: 'chord', fromKey, fromModifiers, toKey, toModifiers, ...cond };
    return validateSingleRule(spec).ok ? spec : null;
  }

  if (kind === 'modifier') {
    const fromKey = typeof entry.fromKey === 'number' ? entry.fromKey : -1;
    const toKey = typeof entry.toKey === 'number' ? entry.toKey : -1;
    const spec: ModifierRemapSpec = { kind: 'modifier', fromKey, toKey, ...cond };
    return validateSingleRule(spec).ok ? spec : null;
  }

  const fromKey = typeof entry.fromKey === 'number' ? entry.fromKey : -1;
  let toIfAlone: KeyMappingKeyAction | undefined;
  if (entry.toIfAlone && typeof entry.toIfAlone === 'object') {
    const aloneRec = entry.toIfAlone as Record<string, unknown>;
    if (typeof aloneRec.key === 'number') {
      const mods = typeof aloneRec.modifiers === 'number' ? aloneRec.modifiers : 0;
      toIfAlone = mods > 0 ? { key: aloneRec.key, modifiers: mods } : { key: aloneRec.key };
    }
  }
  const toWhileHeld = typeof entry.toWhileHeld === 'number' ? entry.toWhileHeld : undefined;
  const toWhileHeldKeys = Array.isArray(entry.toWhileHeldKeys)
    ? entry.toWhileHeldKeys.filter((k): k is number => typeof k === 'number')
    : undefined;
  const aloneTimeoutMs = typeof entry.aloneTimeoutMs === 'number' ? entry.aloneTimeoutMs : undefined;

  const spec: TapHoldRuleSpec = {
    kind: 'tapHold',
    fromKey,
    ...(toIfAlone !== undefined ? { toIfAlone } : {}),
    ...(toWhileHeld !== undefined ? { toWhileHeld } : {}),
    ...(toWhileHeld === undefined && toWhileHeldKeys !== undefined
      ? { toWhileHeldKeys: [...toWhileHeldKeys].sort((a, b) => a - b) }
      : {}),
    ...(aloneTimeoutMs !== undefined ? { aloneTimeoutMs } : {}),
    ...cond,
  };
  return validateSingleRule(spec).ok ? spec : null;
}

/**
 * Parses persisted state from Storage, supporting:
 * - v3 (v0.4.0): chord, modifier, tapHold rules + app conditions
 * - v2 (v0.3.0): 100% lossless migration of structured chord rules
 * - v1 (v0.2.0): graceful migration of legacy equation-based rules
 */
export function parseStoredState(raw: string | null): StoredState {
  if (!raw) return { version: 3, rules: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { version: 3, rules: [] };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { version: 3, rules: [] };
  }
  const record = parsed as Record<string, unknown>;
  const rawRules = Array.isArray(record.rules) ? record.rules : [];
  const rules: StoredRule[] = [];
  const activeSpecs: RuleSpec[] = [];

  if (record.version === 3 || record.version === 2) {
    for (const entry of rawRules) {
      if (!entry || typeof entry !== 'object') continue;
      const r = entry as Record<string, unknown>;
      const spec = parseStoredRuleEntry(r);
      if (!spec) continue;
      const enabled = Boolean(r.enabled);
      const id = typeof r.id === 'string' && r.id.trim() ? r.id : generateRuleId();
      if (enabled && activeSpecs.some((existing) => rulesConflict(spec, existing))) {
        rules.push({ ...spec, id, enabled: false });
      } else {
        if (enabled) activeSpecs.push(spec);
        rules.push({ ...spec, id, enabled });
      }
      if (rules.length >= MAX_RULES) break;
    }
    return { version: 3, rules };
  }

  // Graceful v1 migration ({ version: 1, rules: [{ id, equation, enabled }] })
  if (record.version === 1) {
    for (const entry of rawRules) {
      if (!entry || typeof entry !== 'object') continue;
      const r = entry as Record<string, unknown>;
      if (typeof r.equation !== 'string') continue;
      const parsedEq = parseEquation(r.equation);
      if (!parsedEq.ok) continue;
      const enabled = Boolean(r.enabled);
      const id = typeof r.id === 'string' && r.id.trim() ? r.id : generateRuleId();
      if (enabled && activeSpecs.some((existing) => rulesConflict(parsedEq.rule, existing))) {
        continue;
      }
      if (enabled) activeSpecs.push(parsedEq.rule);
      rules.push({ ...parsedEq.rule, id, enabled });
      if (rules.length >= MAX_RULES) break;
    }
    return { version: 3, rules };
  }

  return { version: 3, rules: [] };
}
