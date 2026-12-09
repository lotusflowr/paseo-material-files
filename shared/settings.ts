import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const DIM_STRENGTHS = [20, 35, 50, 65, 80] as const;

export const displaySettings = defineSettings({
  id: "display",
  scope: "host",
  version: 1,
  schema: z.object({
    /** Dim gitignored entries while they are shown. */
    dimIgnored: z.boolean().default(true),
    /** How much to fade them, in percent: 0 is unchanged, 100 invisible. */
    dimStrength: z.number().int().min(5).max(95).default(50),
    /** "row" fades the icon and name; "name" fades only the name, so the icon keeps its color. */
    dimTarget: z.enum(["row", "name"]).default("row"),
    /** Color changed files and folders by their git status. */
    gitStatus: z.boolean().default(true),
    /** Show the status letter (M, U, A…) after a changed file's name. */
    gitStatusLetters: z.boolean().default(true),
  }),
});

export type DisplaySettings = z.infer<typeof displaySettings.schema>;
export const DEFAULT_DISPLAY: DisplaySettings = displaySettings.schema.parse({});
