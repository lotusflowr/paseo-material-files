import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const DIM_STRENGTHS = [20, 35, 50, 65, 80] as const;

export const displaySettings = defineSettings({
  id: "display",
  scope: "host",
  version: 1,
  schema: z.object({
    /** Leave gitignored files and folders out of the tree. */
    hideIgnored: z.boolean().default(false),
    /** Fade gitignored entries while they are shown. */
    dimIgnored: z.boolean().default(true),
    /** How much to fade them, in percent: 0 is unchanged, 100 invisible. */
    dimStrength: z.number().int().min(5).max(95).default(50),
    /** "row" fades the icon and the name; "name" fades only the name, so the icon keeps its color. */
    dimTarget: z.enum(["row", "name"]).default("row"),
  }),
});

export type DisplaySettings = z.infer<typeof displaySettings.schema>;
export const DEFAULT_DISPLAY: DisplaySettings = displaySettings.schema.parse({});
