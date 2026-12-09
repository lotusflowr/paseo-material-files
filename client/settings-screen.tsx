import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { DIM_STRENGTHS, type DisplaySettings, displaySettings } from "../shared/settings";

export function MaterialFilesSettings({ theme }: PluginSurfaceProps) {
  const settings = useSettings(displaySettings);

  if (settings.status === "invalid") {
    return (
      <SettingsSection title="Gitignored files">
        <SettingsCard>
          <SettingsAction
            label="The saved settings are invalid"
            hint={settings.error}
            actionLabel="Reset to defaults"
            disabled={settings.saving}
            onPress={() => void settings.reset()}
          />
        </SettingsCard>
      </SettingsSection>
    );
  }

  if (settings.status !== "ready") {
    const message =
      settings.status === "loading" ? "Loading…" : `Settings could not be read: ${String(settings.error)}`;
    return (
      <SettingsSection title="Gitignored files">
        <SettingsCard>
          <SettingsRow label={message} />
        </SettingsCard>
      </SettingsSection>
    );
  }

  const values = settings.values as DisplaySettings;
  const update = (patch: Partial<DisplaySettings>) => {
    void settings.save({ ...values, ...patch }, settings.revision);
  };
  const strengths: number[] = DIM_STRENGTHS.includes(values.dimStrength as (typeof DIM_STRENGTHS)[number])
    ? [...DIM_STRENGTHS]
    : [...DIM_STRENGTHS, values.dimStrength].sort((a, b) => a - b);
  const dimming = !values.hideIgnored && values.dimIgnored;
  const saving = settings.saving;

  return (
    <SettingsSection title="Gitignored files">
      <SettingsCard>
        <SettingsSwitch
          label="Hide gitignored files"
          hint="Leave files and folders that git ignores out of the tree. Search leaves them out whenever git is available."
          value={values.hideIgnored}
          disabled={saving}
          onValueChange={(hideIgnored) => update({ hideIgnored })}
        />
        <SettingsSwitch
          label="Dim gitignored files"
          hint="Fade them while they are shown."
          value={values.dimIgnored}
          disabled={saving || values.hideIgnored}
          onValueChange={(dimIgnored) => update({ dimIgnored })}
        />
        <SettingsSelect
          label="Dim strength"
          value={String(values.dimStrength)}
          options={strengths.map((n) => ({ label: `${n}%`, value: String(n) }))}
          disabled={saving || !dimming}
          onValueChange={(value) => update({ dimStrength: Number(value) })}
        />
        <SettingsSelect
          label="What to dim"
          value={values.dimTarget}
          options={[
            { label: "Icon and name", value: "row" },
            { label: "Name only", value: "name" },
          ]}
          disabled={saving || !dimming}
          onValueChange={(value) => update({ dimTarget: value === "name" ? "name" : "row" })}
        />
      </SettingsCard>
      {settings.saveError ? (
        <Text style={{ color: theme.colors.statusDanger, fontSize: 12, marginTop: 8 }}>
          Could not save: {String(settings.saveError)}
        </Text>
      ) : null}
    </SettingsSection>
  );
}
