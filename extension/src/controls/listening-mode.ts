import { getPreferenceValues, openCommandPreferences } from "@raycast/api";
import * as PodsControlCli from "../cli/client";
import { CliError } from "../cli/errors";
import { type SubtitleRevision } from "../commands/launch-context";
import { LISTENING_MODE_PRESENTATION, listeningModeHud } from "../features/presentation";
import { ToastManager } from "../feedback/toast-manager";
import { publishListeningModeSubtitle } from "../subtitles/feature-subtitles";
import {
  extractConfirmedStateReportFromError,
  recordDeviceStatusAfterChange,
  runWithSubtitleOperation,
  showCliFailure,
} from "./control-operation";
import type { ConfirmedStateReport, ListeningModes } from "../features/types";
interface SetListeningModeCommandOptions {
  updateCycleSubtitle: boolean;
}

async function recordListeningModeChange({ state, deviceName }: ConfirmedStateReport<ListeningModes>): Promise<void> {
  await recordDeviceStatusAfterChange({ deviceName, listeningMode: { outcome: "confirmed", state } });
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
      const confirmedReport = await PodsControlCli.setListeningMode(modeToActivate);
      if (updateCycleSubtitle) {
        await publishListeningModeSubtitle(confirmedReport.state, revision);
      }
      await toast.setToSuccess({ titleOverride: listeningModeHud(confirmedReport.state) });
      await recordListeningModeChange(confirmedReport);
    } catch (error) {
      const carriedReport = extractConfirmedStateReportFromError(error, PodsControlCli.extractListeningModeReport);
      if (updateCycleSubtitle) {
        await publishListeningModeSubtitle(carriedReport?.state ?? null, revision);
      }
      await showCliFailure(toast, error, { offRequested: modeToActivate === "off" });
      if (carriedReport) await recordListeningModeChange(carriedReport);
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

async function showCycleFailure(toast: ToastManager, error: unknown): Promise<void> {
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
      const confirmedReport = await PodsControlCli.cycleListeningMode(enabledModes);
      await publishListeningModeSubtitle(confirmedReport.state, revision);
      await toast.setToSuccess({
        titleOverride: listeningModeHud(confirmedReport.state),
      });
      await recordListeningModeChange(confirmedReport);
    } catch (error) {
      const carriedReport = extractConfirmedStateReportFromError(error, PodsControlCli.extractListeningModeReport);
      await publishListeningModeSubtitle(carriedReport?.state ?? null, revision);
      await showCycleFailure(toast, error);
      if (carriedReport) await recordListeningModeChange(carriedReport);
    }
  };

  await runWithSubtitleOperation("listening-mode", toast, run);
}
