import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsRow, SettingsSection, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { DIM_STRENGTHS, type DisplaySettings, displaySettings } from "../shared/settings";

export function MaterialFilesSettings({ theme }: PluginSurfaceProps) {
  const settings = useSettings(displaySettings);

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
  const strengths = DIM_STRENGTHS.includes(values.dimStrength as (typeof DIM_STRENGTHS)[number])
    ? DIM_STRENGTHS
    : [...DIM_STRENGTHS, values.dimStrength].sort((a, b) => a - b);

  return (
    <>
    <SettingsSection title="Git status">
      <SettingsCard>
        <SettingsSwitch
          label="Color files by git status"
          hint="Modified in yellow, new and untracked in green, conflicts in red. Folders get a dot when something inside changed."
          value={values.gitStatus}
          onValueChange={(gitStatus) => update({ gitStatus })}
        />
        <SettingsSwitch
          label="Show status letters"
          hint="M modified, U untracked, A added, R renamed, D deleted, C conflict."
          value={values.gitStatusLetters}
          disabled={!values.gitStatus}
          onValueChange={(gitStatusLetters) => update({ gitStatusLetters })}
        />
      </SettingsCard>
    </SettingsSection>
    <SettingsSection title="Gitignored files">
      <SettingsCard>
        <SettingsSwitch
          label="Dim gitignored files"
          hint="Only while they are shown. The eye button in the Material Files tab hides them."
          value={values.dimIgnored}
          onValueChange={(dimIgnored) => update({ dimIgnored })}
        />
        <SettingsSelect
          label="Dim strength"
          value={String(values.dimStrength)}
          options={strengths.map((n) => ({ label: `${n}%`, value: String(n) }))}
          disabled={!values.dimIgnored}
          onValueChange={(value) => update({ dimStrength: Number(value) })}
        />
        <SettingsSelect
          label="What to dim"
          value={values.dimTarget}
          options={[
            { label: "Icon and name", value: "row" },
            { label: "Name only", value: "name" },
          ]}
          disabled={!values.dimIgnored}
          onValueChange={(value) => update({ dimTarget: value === "name" ? "name" : "row" })}
        />
      </SettingsCard>
      {settings.saveError ? (
        <Text style={{ color: theme.colors.statusDanger, fontSize: 12, marginTop: 8 }}>
          Could not save: {String(settings.saveError)}
        </Text>
      ) : null}
    </SettingsSection>
    </>
  );
}
