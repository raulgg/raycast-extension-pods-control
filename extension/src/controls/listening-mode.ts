import { getPreferenceValues, openCommandPreferences } from "@raycast/api";
import * as PodsControlCli from "../cli/client";
import { CliError } from "../cli/errors";
import { deviceNameFromPayload } from "../cli/protocol";
import { type SubtitleRevision } from "../commands/launch-context";
import { recordFeatureReads } from "../confirmed-state/write";
import { LISTENING_MODE_PRESENTATION, listeningModeHud } from "../features/presentation";
import { ToastManager } from "../feedback/toast-manager";
import { publishListeningModeSubtitle } from "../subtitles/feature-subtitles";
import { runWithSubtitleOperation, showCliFailure } from "./control-operation";
import type { ConfirmedRead, ListeningModes } from "../features/types";
interface SetListeningModeCommandOptions {
  updateCycleSubtitle: boolean;
}

function recordConfirmedListeningMode(confirmedRead: ConfirmedRead<ListeningModes>): void {
  recordFeatureReads({ listeningMode: { status: "fulfilled", value: confirmedRead } });
}

function confirmedListeningModeCarriedBy(error: unknown): ConfirmedRead<ListeningModes> | null {
  if (!(error instanceof CliError)) return null;
  const mode = PodsControlCli.confirmedListeningMode(error.payload);
  return mode ? { state: mode, deviceName: deviceNameFromPayload(error.payload) } : null;
}

export async function runSetListeningModeCommand(
  modeToActivate: ListeningModes,
  { updateCycleSubtitle }: SetListeningModeCommandOptions,
): Promise<void> {
  const { label } = LISTENING_MODE_PRESENTATION[modeToActivate];
  const toast = new ToastManager({
    loading: `Setting to ${label}...`,
    success: listeningModeHud(modeToActivate),
    failure: `Failed to set ${label}`,
  });
  await toast.setToLoading();

  const run = async (revision: SubtitleRevision): Promise<void> => {
    try {
      const confirmedRead = await PodsControlCli.setListeningMode(modeToActivate);
      recordConfirmedListeningMode(confirmedRead);
      if (updateCycleSubtitle) {
        await publishListeningModeSubtitle(confirmedRead.state, revision);
      }
      await toast.setToSuccess({ titleOverride: listeningModeHud(confirmedRead.state) });
    } catch (error) {
      const carriedRead = confirmedListeningModeCarriedBy(error);
      if (carriedRead) recordConfirmedListeningMode(carriedRead);
      if (updateCycleSubtitle) {
        await publishListeningModeSubtitle(carriedRead?.state ?? null, revision);
      }
      await showCliFailure(toast, error, { offRequested: modeToActivate === "off" });
    }
  };

  await runWithSubtitleOperation("listening-mode", toast, run);
}

function getEnabledListeningModes(): ListeningModes[] {
  const preferences = getPreferenceValues<Preferences.CycleListeningMode>();
  const enabledModes: ListeningModes[] = [];
  if (preferences.cycleOff) enabledModes.push("off");
  if (preferences.cycleTransparency) enabledModes.push("transparency");
  if (preferences.cycleAdaptive) enabledModes.push("adaptive");
  if (preferences.cycleAnc) enabledModes.push("noise-cancellation");
  return enabledModes;
}

export async function runCycleListeningModeCommand(): Promise<void> {
  const toast = new ToastManager({
    loading: "Cycling listening mode...",
    success: "Cycled listening mode",
    failure: "Failed to cycle listening mode",
  });
  await toast.setToLoading();

  const enabledModes = getEnabledListeningModes();
  if (enabledModes.length < 2) {
    await toast.setToFailure({
      error: new Error("Enable at least two listening modes in Cycle Listening Mode preferences."),
      action: {
        title: "Open Command Preferences",
        onAction: openCommandPreferences,
      },
    });
    return;
  }

  const run = async (revision: SubtitleRevision): Promise<void> => {
    try {
      const confirmedRead = await PodsControlCli.cycleListeningMode(enabledModes);
      recordConfirmedListeningMode(confirmedRead);
      await publishListeningModeSubtitle(confirmedRead.state, revision);
      await toast.setToSuccess({
        titleOverride: listeningModeHud(confirmedRead.state),
      });
    } catch (error) {
      const carriedRead = confirmedListeningModeCarriedBy(error);
      if (carriedRead) recordConfirmedListeningMode(carriedRead);
      await publishListeningModeSubtitle(carriedRead?.state ?? null, revision);
      if (error instanceof CliError && error.code === "unsupported") {
        await toast.setToFailure({
          error: new Error(
            "The connected device supports fewer than two of the enabled listening modes. Adjust the command preferences.",
          ),
          action: {
            title: "Open Command Preferences",
            onAction: openCommandPreferences,
          },
        });
        return;
      }
      await showCliFailure(toast, error, { offRequested: false });
    }
  };

  await runWithSubtitleOperation("listening-mode", toast, run);
}
