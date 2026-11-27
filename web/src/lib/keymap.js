// Exact 82-key ANSI 75% Yenkee Odyssey (YKB 31) layout mapped to EVision LED indices (0..89).
// Verified from live `cmd 0x07` keymap, `cmd 0x1B` LED table, and `keyboarddevice.xml`.

export const KEYMAP = [
  // Row 0: Function row + Del (y = 0)
  { led: 0, id: "Esc", label: "Esc", x: 0, y: 0, w: 1, h: 1 },
  { led: 1, id: "F1", label: "F1", x: 1.35, y: 0, w: 1, h: 1 },
  { led: 2, id: "F2", label: "F2", x: 2.35, y: 0, w: 1, h: 1 },
  { led: 3, id: "F3", label: "F3", x: 3.35, y: 0, w: 1, h: 1 },
  { led: 4, id: "F4", label: "F4", x: 4.35, y: 0, w: 1, h: 1 },
  { led: 5, id: "F5", label: "F5", x: 5.6, y: 0, w: 1, h: 1 },
  { led: 6, id: "F6", label: "F6", x: 6.6, y: 0, w: 1, h: 1 },
  { led: 7, id: "F7", label: "F7", x: 7.6, y: 0, w: 1, h: 1 },
  { led: 8, id: "F8", label: "F8", x: 8.6, y: 0, w: 1, h: 1 },
  { led: 9, id: "F9", label: "F9", x: 9.85, y: 0, w: 1, h: 1 },
  { led: 10, id: "F10", label: "F10", x: 10.85, y: 0, w: 1, h: 1 },
  { led: 11, id: "F11", label: "F11", x: 11.85, y: 0, w: 1, h: 1 },
  { led: 12, id: "F12", label: "F12", x: 12.85, y: 0, w: 1, h: 1 },
  { led: 13, id: "Del", label: "Del", x: 14.1, y: 0, w: 1, h: 1 },

  // Row 1: Number row + Backspace + Home (y = 1.25)
  { led: 15, id: "`", label: "`", sub: "~", x: 0, y: 1.25, w: 1, h: 1 },
  { led: 16, id: "1", label: "1", x: 1, y: 1.25, w: 1, h: 1 },
  { led: 17, id: "2", label: "2", x: 2, y: 1.25, w: 1, h: 1 },
  { led: 18, id: "3", label: "3", x: 3, y: 1.25, w: 1, h: 1 },
  { led: 19, id: "4", label: "4", x: 4, y: 1.25, w: 1, h: 1 },
  { led: 20, id: "5", label: "5", x: 5, y: 1.25, w: 1, h: 1 },
  { led: 21, id: "6", label: "6", x: 6, y: 1.25, w: 1, h: 1 },
  { led: 22, id: "7", label: "7", x: 7, y: 1.25, w: 1, h: 1 },
  { led: 23, id: "8", label: "8", x: 8, y: 1.25, w: 1, h: 1 },
  { led: 24, id: "9", label: "9", x: 9, y: 1.25, w: 1, h: 1 },
  { led: 25, id: "0", label: "0", x: 10, y: 1.25, w: 1, h: 1 },
  { led: 26, id: "-", label: "-", x: 11, y: 1.25, w: 1, h: 1 },
  { led: 27, id: "=", label: "=", x: 12, y: 1.25, w: 1, h: 1 },
  { led: 28, id: "Back", label: "Back", x: 13, y: 1.25, w: 2, h: 1 },
  { led: 29, id: "Home", label: "Home", x: 15.25, y: 1.25, w: 1, h: 1 },

  // Row 2: QWERTY + End (y = 2.25)
  { led: 30, id: "Tab", label: "Tab", x: 0, y: 2.25, w: 1.5, h: 1 },
  { led: 31, id: "Q", label: "Q", x: 1.5, y: 2.25, w: 1, h: 1 },
  { led: 32, id: "W", label: "W", x: 2.5, y: 2.25, w: 1, h: 1 },
  { led: 33, id: "E", label: "E", x: 3.5, y: 2.25, w: 1, h: 1 },
  { led: 34, id: "R", label: "R", x: 4.5, y: 2.25, w: 1, h: 1 },
  { led: 35, id: "T", label: "T", x: 5.5, y: 2.25, w: 1, h: 1 },
  { led: 36, id: "Y", label: "Y", x: 6.5, y: 2.25, w: 1, h: 1 },
  { led: 37, id: "U", label: "U", x: 7.5, y: 2.25, w: 1, h: 1 },
  { led: 38, id: "I", label: "I", x: 8.5, y: 2.25, w: 1, h: 1 },
  { led: 39, id: "O", label: "O", x: 9.5, y: 2.25, w: 1, h: 1 },
  { led: 40, id: "P", label: "P", x: 10.5, y: 2.25, w: 1, h: 1 },
  { led: 41, id: "[", label: "[", x: 11.5, y: 2.25, w: 1, h: 1 },
  { led: 42, id: "]", label: "]", x: 12.5, y: 2.25, w: 1, h: 1 },
  { led: 43, id: "\\", label: "\\", x: 13.5, y: 2.25, w: 1.5, h: 1 },
  { led: 44, id: "End", label: "End", x: 15.25, y: 2.25, w: 1, h: 1 },

  // Row 3: ASDF + Enter + PgUp (y = 3.25)
  { led: 45, id: "Caps", label: "Caps", x: 0, y: 3.25, w: 1.75, h: 1 },
  { led: 46, id: "A", label: "A", x: 1.75, y: 3.25, w: 1, h: 1 },
  { led: 47, id: "S", label: "S", x: 2.75, y: 3.25, w: 1, h: 1 },
  { led: 48, id: "D", label: "D", x: 3.75, y: 3.25, w: 1, h: 1 },
  { led: 49, id: "F", label: "F", x: 4.75, y: 3.25, w: 1, h: 1 },
  { led: 50, id: "G", label: "G", x: 5.75, y: 3.25, w: 1, h: 1 },
  { led: 51, id: "H", label: "H", x: 6.75, y: 3.25, w: 1, h: 1 },
  { led: 52, id: "J", label: "J", x: 7.75, y: 3.25, w: 1, h: 1 },
  { led: 53, id: "K", label: "K", x: 8.75, y: 3.25, w: 1, h: 1 },
  { led: 54, id: "L", label: "L", x: 9.75, y: 3.25, w: 1, h: 1 },
  { led: 55, id: ";", label: ";", x: 10.75, y: 3.25, w: 1, h: 1 },
  { led: 56, id: "'", label: "'", x: 11.75, y: 3.25, w: 1, h: 1 },
  { led: 58, id: "Enter", label: "Enter", x: 12.75, y: 3.25, w: 2.25, h: 1 },
  { led: 59, id: "PgUp", label: "PgUp", x: 15.25, y: 3.25, w: 1, h: 1 },

  // Row 4: ZXCV + Up + PgDn (y = 4.25)
  { led: 60, id: "LShift", label: "Shift", x: 0, y: 4.25, w: 2.25, h: 1 },
  { led: 62, id: "Z", label: "Z", x: 2.25, y: 4.25, w: 1, h: 1 },
  { led: 63, id: "X", label: "X", x: 3.25, y: 4.25, w: 1, h: 1 },
  { led: 64, id: "C", label: "C", x: 4.25, y: 4.25, w: 1, h: 1 },
  { led: 65, id: "V", label: "V", x: 5.25, y: 4.25, w: 1, h: 1 },
  { led: 66, id: "B", label: "B", x: 6.25, y: 4.25, w: 1, h: 1 },
  { led: 67, id: "N", label: "N", x: 7.25, y: 4.25, w: 1, h: 1 },
  { led: 68, id: "M", label: "M", x: 8.25, y: 4.25, w: 1, h: 1 },
  { led: 69, id: ",", label: ",", x: 9.25, y: 4.25, w: 1, h: 1 },
  { led: 70, id: ".", label: ".", x: 10.25, y: 4.25, w: 1, h: 1 },
  { led: 71, id: "/", label: "/", x: 11.25, y: 4.25, w: 1, h: 1 },
  { led: 72, id: "RShift", label: "Shift", x: 12.25, y: 4.25, w: 1.75, h: 1 },
  { led: 73, id: "Up", label: "↑", x: 14.25, y: 4.25, w: 1, h: 1 },
  { led: 74, id: "PgDn", label: "PgDn", x: 15.25, y: 4.25, w: 1, h: 1 },

  // Row 5: Bottom modifiers + Space + Arrow cluster (y = 5.25)
  { led: 75, id: "LCtrl", label: "Ctrl", x: 0, y: 5.25, w: 1.25, h: 1 },
  { led: 76, id: "Win", label: "Win", x: 1.25, y: 5.25, w: 1.25, h: 1 },
  { led: 77, id: "LAlt", label: "Alt", x: 2.5, y: 5.25, w: 1.25, h: 1 },
  { led: 81, id: "Space", label: "Space", x: 3.75, y: 5.25, w: 6.25, h: 1 },
  { led: 84, id: "RAlt", label: "Alt", x: 10, y: 5.25, w: 1, h: 1 },
  { led: 85, id: "Fn", label: "Fn", x: 11, y: 5.25, w: 1, h: 1 },
  { led: 86, id: "RCtrl", label: "Ctrl", x: 12, y: 5.25, w: 1, h: 1 },
  { led: 87, id: "Left", label: "←", x: 13.25, y: 5.25, w: 1, h: 1 },
  { led: 88, id: "Down", label: "↓", x: 14.25, y: 5.25, w: 1, h: 1 },
  { led: 89, id: "Right", label: "→", x: 15.25, y: 5.25, w: 1, h: 1 },
];

export const KNOB = {
  led: 14,
  label: "Vol",
  cx: 15.75,
  cy: 0.5,
  r: 0.48,
};

export const KEY_GROUPS = {
  WASD: [32, 46, 47, 48],
  ARROWS: [73, 87, 88, 89],
  FROW: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  MODIFIERS: [0, 28, 30, 45, 58, 60, 72, 75, 76, 77, 84, 85, 86],
};
