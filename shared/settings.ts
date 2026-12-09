import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const DIM_STRENGTHS = [20, 35, 50, 65, 80] as const;

export const displaySettings = defineSettings({
  id: "display",
  scope: "host",
  version: 1,
  schema: z.object({
    hideIgnored: z.boolean().default(false),
    dimIgnored: z.boolean().default(true),
    dimStrength: z.number().int().min(5).max(95).default(50),
    dimTarget: z.enum(["row", "name"]).default("row"),
  }),
});

export type DisplaySettings = z.infer<typeof displaySettings.schema>;
export const DEFAULT_DISPLAY: DisplaySettings = displaySettings.schema.parse({});
