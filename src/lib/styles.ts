// One-tap rewrite styles, shared by the Telegram buttons and the web Rewrite menu.
export const STYLE_PRESETS = {
  shorter: {
    label: "Shorter",
    instruction: "Make it noticeably shorter: keep only what matters most.",
  },
  formal: { label: "More formal", instruction: "Make the tone more formal and polished." },
  manager: {
    label: "For my manager",
    instruction: "Rewrite it for my manager: lead with outcomes and impact, drop internal detail.",
  },
} as const;

export type StylePreset = keyof typeof STYLE_PRESETS;

export function isStylePreset(value: string): value is StylePreset {
  return Object.hasOwn(STYLE_PRESETS, value);
}
