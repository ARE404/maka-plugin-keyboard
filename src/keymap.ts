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

// Exact limits enforced by Apache Maka PR #7673:
// - products/maka/desktop-shell/src/key_mapping.rs
// - products/maka/desktop-shell/src/leases.rs
// - products/maka/workbench/app/desktopLeaseHost.ts
export const MAX_RULES = 64;
export const CHORD_COUNT = 16;
export const MAX_SUMMARY_BYTES = 256;
export const MAX_DETAILS_COUNT = 8;
export const MAX_DETAIL_BYTES = 160;
export const MAX_SCOPE_DIGEST_BYTES = 128;

// 4-bit modifier mask from packages/plugin-sdk/src/workbench.ts
export const MOD_SHIFT = 1;
export const MOD_CONTROL = 2;
export const MOD_OPTION = 4;
export const MOD_COMMAND = 8;
export const MAX_MODIFIERS = 15;

export type KeyCategory = 'letters' | 'digits' | 'editing' | 'arrows';

export interface SupportedKeySpec {
  readonly code: number;
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly category: KeyCategory;
  readonly aliases: readonly string[];
}

export interface KeyMappingRule {
  readonly fromKey: number;
  readonly fromModifiers: number;
  readonly toKey: number;
  readonly toModifiers: number;
}

export interface StoredRule extends KeyMappingRule {
  readonly id: string;
  readonly enabled: boolean;
}

export interface StoredState {
  readonly version: 2;
  readonly rules: StoredRule[];
}

export interface KeyPreset {
  readonly id: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly rules: readonly KeyMappingRule[];
}

export interface LeaseRequestPayload {
  readonly capability: 'keyMapping';
  readonly summary: string;
  readonly details: readonly string[];
  readonly scopeDigest: string;
}

export type CompileRuleErrorCode =
  | 'empty'
  | 'tooMany'
  | 'unsupportedFromKey'
  | 'unsupportedToKey'
  | 'invalidFromModifiers'
  | 'invalidToModifiers'
  | 'selfLoop'
  | 'duplicateChord';

export type CompileRulesResult =
  | { readonly ok: true; readonly rules: readonly KeyMappingRule[] }
  | {
      readonly ok: false;
      readonly code: CompileRuleErrorCode;
      readonly ruleIndex?: number;
      readonly message: string;
    };

export interface ParsedEquationResult {
  readonly ok: true;
  readonly rule: KeyMappingRule;
}

export interface ParsedEquationError {
  readonly ok: false;
  readonly reason: 'format' | 'unsupportedKey' | 'unknownToken' | 'missingKey' | 'selfLoop';
  readonly token?: string;
}

/**
 * Exact 45 macOS Carbon virtual key codes (HIToolbox/Events.h) accepted by
 * products/maka/desktop-shell/src/key_mapping.rs::is_supported_key.
 *
 * CapsLock (0x39), standalone modifier keys, punctuation, and function keys
 * are intentionally omitted because CompiledRuleSet::compile rejects them.
 */
export const SUPPORTED_KEYS: readonly SupportedKeySpec[] = [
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

  // Control & Editing (5)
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
    code: 0x35,
    id: 'escape',
    label: 'Escape',
    shortLabel: '⎋',
    category: 'editing',
    aliases: ['escape', 'esc'],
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
] as const;

const KEY_BY_CODE = new Map<number, SupportedKeySpec>(
  SUPPORTED_KEYS.map((item) => [item.code, item]),
);

const KEY_BY_ALIAS = new Map<string, SupportedKeySpec>();
for (const spec of SUPPORTED_KEYS) {
  for (const alias of spec.aliases) {
    KEY_BY_ALIAS.set(alias, spec);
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
};

const KNOWN_UNSUPPORTED_KEYS = new Set<string>([
  'capslock',
  'caps',
  'caps_lock',
  'caps-lock',
  'fn',
  'function',
  'home',
  'end',
  'pageup',
  'pagedown',
  'forwarddelete',
  'insert',
  'f1',
  'f2',
  'f3',
  'f4',
  'f5',
  'f6',
  'f7',
  'f8',
  'f9',
  'f10',
  'f11',
  'f12',
]);

export const MODIFIER_OPTIONS = [
  { bit: MOD_CONTROL, name: 'Ctrl', symbol: '⌃' },
  { bit: MOD_OPTION, name: 'Option', symbol: '⌥' },
  { bit: MOD_SHIFT, name: 'Shift', symbol: '⇧' },
  { bit: MOD_COMMAND, name: 'Cmd', symbol: '⌘' },
] as const;

export const KEY_PRESETS: readonly KeyPreset[] = [
  {
    id: 'vim-arrows',
    titleKey: 'Vim Arrows (Ctrl+H/J/K/L)',
    descriptionKey: 'Map Ctrl+H/J/K/L to Left, Down, Up, and Right arrow keys.',
    rules: [
      { fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: 0x7b, toModifiers: 0 }, // Ctrl+H -> Left
      { fromKey: 0x26, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0 }, // Ctrl+J -> Down
      { fromKey: 0x28, fromModifiers: MOD_CONTROL, toKey: 0x7e, toModifiers: 0 }, // Ctrl+K -> Up
      { fromKey: 0x25, fromModifiers: MOD_CONTROL, toKey: 0x7c, toModifiers: 0 }, // Ctrl+L -> Right
    ],
  },
  {
    id: 'emacs-arrows',
    titleKey: 'Emacs Navigation (Ctrl+P/N/B/F)',
    descriptionKey: 'Map Ctrl+P/N/B/F to Up, Down, Left, and Right arrow keys.',
    rules: [
      { fromKey: 0x23, fromModifiers: MOD_CONTROL, toKey: 0x7e, toModifiers: 0 }, // Ctrl+P -> Up
      { fromKey: 0x2d, fromModifiers: MOD_CONTROL, toKey: 0x7d, toModifiers: 0 }, // Ctrl+N -> Down
      { fromKey: 0x0b, fromModifiers: MOD_CONTROL, toKey: 0x7b, toModifiers: 0 }, // Ctrl+B -> Left
      { fromKey: 0x03, fromModifiers: MOD_CONTROL, toKey: 0x7c, toModifiers: 0 }, // Ctrl+F -> Right
    ],
  },
  {
    id: 'quick-escape',
    titleKey: 'Quick Escape (Ctrl+G → Esc)',
    descriptionKey: 'Trigger Escape from the home row with Ctrl+G.',
    rules: [
      { fromKey: 0x05, fromModifiers: MOD_CONTROL, toKey: 0x35, toModifiers: 0 }, // Ctrl+G -> Escape
    ],
  },
  {
    id: 'windows-editing',
    titleKey: 'Windows Editing (Ctrl+C/V/X/Z → Cmd)',
    descriptionKey: 'Map Ctrl+C, Ctrl+V, Ctrl+X, and Ctrl+Z to Command shortcuts.',
    rules: [
      { fromKey: 0x08, fromModifiers: MOD_CONTROL, toKey: 0x08, toModifiers: MOD_COMMAND }, // Ctrl+C -> Cmd+C
      { fromKey: 0x09, fromModifiers: MOD_CONTROL, toKey: 0x09, toModifiers: MOD_COMMAND }, // Ctrl+V -> Cmd+V
      { fromKey: 0x07, fromModifiers: MOD_CONTROL, toKey: 0x07, toModifiers: MOD_COMMAND }, // Ctrl+X -> Cmd+X
      { fromKey: 0x06, fromModifiers: MOD_CONTROL, toKey: 0x06, toModifiers: MOD_COMMAND }, // Ctrl+Z -> Cmd+Z
    ],
  },
  {
    id: 'terminal-edit',
    titleKey: 'Terminal Edit (Ctrl+H → Delete, Ctrl+M → Return)',
    descriptionKey: 'Use classic Ctrl+H for Delete and Ctrl+M for Return everywhere.',
    rules: [
      { fromKey: 0x04, fromModifiers: MOD_CONTROL, toKey: 0x33, toModifiers: 0 }, // Ctrl+H -> Delete
      { fromKey: 0x2e, fromModifiers: MOD_CONTROL, toKey: 0x24, toModifiers: 0 }, // Ctrl+M -> Return
    ],
  },
];

export function isSupportedKey(code: number): boolean {
  return Number.isInteger(code) && KEY_BY_CODE.has(code);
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

export function formatRule(rule: KeyMappingRule, style: 'text' | 'symbols' = 'text'): string {
  return `${formatChord(rule.fromKey, rule.fromModifiers, style)} → ${formatChord(rule.toKey, rule.toModifiers, style)}`;
}

export function validateSingleRule(
  rule: KeyMappingRule,
  existingRules: readonly Pick<KeyMappingRule, 'fromKey' | 'fromModifiers'>[] = [],
): { readonly ok: true } | { readonly ok: false; readonly code: CompileRuleErrorCode } {
  if (!isSupportedKey(rule.fromKey)) return { ok: false, code: 'unsupportedFromKey' };
  if (!isSupportedKey(rule.toKey)) return { ok: false, code: 'unsupportedToKey' };
  if (!isValidModifiers(rule.fromModifiers)) return { ok: false, code: 'invalidFromModifiers' };
  if (!isValidModifiers(rule.toModifiers)) return { ok: false, code: 'invalidToModifiers' };
  if (rule.fromKey === rule.toKey && rule.fromModifiers === rule.toModifiers) {
    return { ok: false, code: 'selfLoop' };
  }
  const targetChord = chordKey(rule.fromKey, rule.fromModifiers);
  for (const existing of existingRules) {
    if (chordKey(existing.fromKey, existing.fromModifiers) === targetChord) {
      return { ok: false, code: 'duplicateChord' };
    }
  }
  return { ok: true };
}

/**
 * Mirrors CompiledRuleSet::compile in products/maka/desktop-shell/src/key_mapping.rs.
 */
export function compileActiveRules(rules: readonly KeyMappingRule[]): CompileRulesResult {
  if (rules.length === 0) {
    return { ok: false, code: 'empty', message: 'At least one enabled rule is required.' };
  }
  if (rules.length > MAX_RULES) {
    return {
      ok: false,
      code: 'tooMany',
      message: `At most ${MAX_RULES} rules can be active at once.`,
    };
  }
  const seen = new Set<string>();
  const compiled: KeyMappingRule[] = [];
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i]!;
    if (!isSupportedKey(rule.fromKey)) {
      return {
        ok: false,
        code: 'unsupportedFromKey',
        ruleIndex: i,
        message: `Unsupported fromKey: ${rule.fromKey}`,
      };
    }
    if (!isSupportedKey(rule.toKey)) {
      return {
        ok: false,
        code: 'unsupportedToKey',
        ruleIndex: i,
        message: `Unsupported toKey: ${rule.toKey}`,
      };
    }
    if (!isValidModifiers(rule.fromModifiers)) {
      return {
        ok: false,
        code: 'invalidFromModifiers',
        ruleIndex: i,
        message: `fromModifiers out of range (0..15): ${rule.fromModifiers}`,
      };
    }
    if (!isValidModifiers(rule.toModifiers)) {
      return {
        ok: false,
        code: 'invalidToModifiers',
        ruleIndex: i,
        message: `toModifiers out of range (0..15): ${rule.toModifiers}`,
      };
    }
    if (rule.fromKey === rule.toKey && rule.fromModifiers === rule.toModifiers) {
      return {
        ok: false,
        code: 'selfLoop',
        ruleIndex: i,
        message: 'Self-loop key mapping rule is not allowed.',
      };
    }
    const ck = chordKey(rule.fromKey, rule.fromModifiers);
    if (seen.has(ck)) {
      return {
        ok: false,
        code: 'duplicateChord',
        ruleIndex: i,
        message: `Duplicate mapping chord: ${formatChord(rule.fromKey, rule.fromModifiers)}`,
      };
    }
    seen.add(ck);
    compiled.push({
      fromKey: rule.fromKey,
      fromModifiers: rule.fromModifiers,
      toKey: rule.toKey,
      toModifiers: rule.toModifiers,
    });
  }
  return { ok: true, rules: compiled };
}

function parseChordString(
  raw: string,
):
  | { readonly ok: true; readonly key: number; readonly modifiers: number }
  | ParsedEquationError {
  const cleaned = raw.trim();
  if (!cleaned) return { ok: false, reason: 'missingKey' };
  const tokens = cleaned
    .split(/[+\s]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return { ok: false, reason: 'missingKey' };

  let modifiers = 0;
  let key: number | null = null;
  for (const token of tokens) {
    const mod = MODIFIER_ALIASES[token];
    if (mod !== undefined) {
      modifiers |= mod;
      continue;
    }
    if (KNOWN_UNSUPPORTED_KEYS.has(token)) {
      return { ok: false, reason: 'unsupportedKey', token };
    }
    const spec = KEY_BY_ALIAS.get(token);
    if (spec !== undefined) {
      if (key !== null) {
        return { ok: false, reason: 'format', token };
      }
      key = spec.code;
      continue;
    }
    return { ok: false, reason: 'unknownToken', token };
  }
  if (key === null) return { ok: false, reason: 'missingKey' };
  return { ok: true, key, modifiers };
}

export function parseEquation(raw: string): ParsedEquationResult | ParsedEquationError {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(.+?)(?:->|→|=)(.+)$/);
  if (!match) return { ok: false, reason: 'format' };
  const left = parseChordString(match[1]!);
  if (!left.ok) return left;
  const right = parseChordString(match[2]!);
  if (!right.ok) return right;
  if (left.key === right.key && left.modifiers === right.modifiers) {
    return { ok: false, reason: 'selfLoop' };
  }
  return {
    ok: true,
    rule: {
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
    // Edge case: maxBytes too small for ellipsis + first char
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
 * Independent of rule ordering in UI; changes whenever any active rule is added,
 * removed, toggled, or modified. Always 70 ASCII bytes (<= 128B limit).
 */
export function computeScopeDigest(rules: readonly KeyMappingRule[]): string {
  const canonical = [...rules]
    .sort(
      (a, b) =>
        a.fromKey - b.fromKey ||
        a.fromModifiers - b.fromModifiers ||
        a.toKey - b.toKey ||
        a.toModifiers - b.toModifiers,
    )
    .map((r) => `${r.fromKey}:${r.fromModifiers}->${r.toKey}:${r.toModifiers}`)
    .join(';');
  const digest = `km-v1-${sha256Hex(canonical)}`;
  return truncateUtf8(digest, MAX_SCOPE_DIGEST_BYTES);
}

export interface BuildLeaseRequestOptions {
  readonly summaryText: string;
  readonly formatMoreRules?: (remaining: number) => string;
}

/**
 * Builds a lease request strictly guaranteed to satisfy all #7673 byte limits:
 * - summary: non-empty, <= 256 UTF-8 bytes
 * - details: length <= 8, each item non-empty & <= 160 UTF-8 bytes
 * - scopeDigest: deterministic, <= 128 UTF-8 bytes
 */
export function buildLeaseRequest(
  activeRules: readonly KeyMappingRule[],
  options: BuildLeaseRequestOptions,
): LeaseRequestPayload {
  const rawSummary = options.summaryText.trim() || `Remap ${activeRules.length} global keyboard rules`;
  const summary = truncateUtf8(rawSummary, MAX_SUMMARY_BYTES);

  const details: string[] = [];
  if (activeRules.length <= MAX_DETAILS_COUNT) {
    for (const rule of activeRules) {
      const line = truncateUtf8(formatRule(rule), MAX_DETAIL_BYTES);
      if (line) details.push(line);
    }
  } else {
    const visibleCount = MAX_DETAILS_COUNT - 1;
    for (let i = 0; i < visibleCount; i++) {
      const line = truncateUtf8(formatRule(activeRules[i]!), MAX_DETAIL_BYTES);
      if (line) details.push(line);
    }
    const remaining = activeRules.length - visibleCount;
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
    scopeDigest: computeScopeDigest(activeRules),
  };
}

let idCounter = 0;

export function generateRuleId(): string {
  idCounter += 1;
  return `km-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Parses persisted state from Storage, supporting both v2 structured rules
 * and graceful migration from legacy v1 equation-based rules.
 */
export function parseStoredState(raw: string | null): StoredState {
  if (!raw) return { version: 2, rules: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { version: 2, rules: [] };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { version: 2, rules: [] };
  }
  const record = parsed as Record<string, unknown>;
  const rawRules = Array.isArray(record.rules) ? record.rules : [];
  const rules: StoredRule[] = [];
  const seenChords = new Set<string>();

  if (record.version === 2) {
    for (const entry of rawRules) {
      if (!entry || typeof entry !== 'object') continue;
      const r = entry as Record<string, unknown>;
      const fromKey = typeof r.fromKey === 'number' ? r.fromKey : -1;
      const fromModifiers = typeof r.fromModifiers === 'number' ? r.fromModifiers : -1;
      const toKey = typeof r.toKey === 'number' ? r.toKey : -1;
      const toModifiers = typeof r.toModifiers === 'number' ? r.toModifiers : -1;
      const enabled = Boolean(r.enabled);
      const id = typeof r.id === 'string' && r.id.trim() ? r.id : generateRuleId();
      const check = validateSingleRule({ fromKey, fromModifiers, toKey, toModifiers });
      if (!check.ok) continue;
      const ck = chordKey(fromKey, fromModifiers);
      if (enabled && seenChords.has(ck)) {
        rules.push({ id, fromKey, fromModifiers, toKey, toModifiers, enabled: false });
        continue;
      }
      if (enabled) seenChords.add(ck);
      rules.push({ id, fromKey, fromModifiers, toKey, toModifiers, enabled });
      if (rules.length >= MAX_RULES) break;
    }
    return { version: 2, rules };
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
      const ck = chordKey(parsedEq.rule.fromKey, parsedEq.rule.fromModifiers);
      if (enabled && seenChords.has(ck)) continue;
      if (enabled) seenChords.add(ck);
      rules.push({ id, ...parsedEq.rule, enabled });
      if (rules.length >= MAX_RULES) break;
    }
    return { version: 2, rules };
  }

  return { version: 2, rules: [] };
}
