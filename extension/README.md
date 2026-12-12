# Pods Control

Control your AirPods or Beats without leaving the keyboard. When someone stops by your desk, press a hotkey to go from Noise Cancellation to Transparency. Press it again to bring back Noise Cancellation.

Want your music to quiet down when you speak? Turn on **Conversation Awareness**. You can see and change both settings right in Raycast's Root Search with the **Pods Status widget**.

## Requirements

- A Mac and a [compatible pair of AirPods or Beats](https://github.com/raulgg/pods-control/blob/HEAD/docs/compatibility.md). Available features depend on your model and firmware.
- [pods-control CLI](https://github.com/raulgg/pods-control) 0.5.0 or later. You can install it from Raycast.

## Get started

1. Connect your AirPods or Beats to your Mac.
2. Run **Manage CLI** in Raycast. It checks for Homebrew and Apple's developer tools and guides you through installation.
3. In Raycast settings, assign a hotkey such as ⌥C to **Cycle Listening Mode**. By default, it alternates between Transparency and Noise Cancellation on devices that support both.
4. To add the widget, open **Manage Widgets** and choose **Pods Status**.

## Commands

Use a **Set** command to go straight to a particular mode, or use **Cycle Listening Mode** to move through your favorites with one shortcut.

| Command                           | What it does                                                              |
| --------------------------------- | ------------------------------------------------------------------------- |
| **Set to Noise Cancellation**     | Blocks outside sound.                                                     |
| **Set to Transparency**           | Lets outside sound through.                                               |
| **Set to Adaptive**               | Blends Noise Cancellation and Transparency based on your surroundings.    |
| **Set to Off**                    | Uses neither Noise Cancellation nor Transparency.                         |
| **Cycle Listening Mode**          | Moves to the next enabled listening mode.                                 |
| **Toggle Conversation Awareness** | Choose whether your music gets quieter when you speak.                    |
| **Refresh Pods Status**           | Reads both features for the command subtitles and the Pods Status widget. |
| **Manage CLI**                    | Installs, updates, or repairs the CLI.                                    |

**Set to Adaptive** and **Set to Off** are disabled by default. Enable them in Raycast settings if you want dedicated shortcuts. Adaptive requires a compatible model. For Off, also turn on **Off Listening Mode** in your device settings.

### Choose which modes to cycle through

In the preferences for **Cycle Listening Mode**, select at least two options under **Modes to Cycle Through**. These choices are independent of the individual **Set** commands.

The order is Off → Transparency → Adaptive → Noise Cancellation, then back to the start. Cycling skips modes you haven't selected and modes your device doesn't support.

## See the confirmed state

After a change, look for a confirmation such as **Set to Noise Cancellation ●**. Raycast can show it as a toast or, when the window is closed, a HUD.

The subtitles next to **Cycle Listening Mode** and **Toggle Conversation Awareness** show what macOS confirmed. Run **Refresh Pods Status** to read both features again, or turn on its background updates for a status refresh about once a minute.

### Pods Status widget

Keep **Refresh Pods Status** turned on so the widget can request a fresh reading in the background. The card shows your device name and the features it supports. Hover over a row's icon to identify the feature.

Click the device name to open **Bluetooth Settings**, the listening mode to cycle through your choices, or the Conversation Awareness value to toggle it. Press ⌘K on the card for more actions.

- **Unavailable** means macOS isn't reporting the feature right now. For Conversation Awareness, check that your AirPods or Beats are the audio output.
- **—** means there's no confirmed value to show.
- A **clock** means the value may be out of date. Hover over it to see why and when the value was last confirmed.

A row showing **Unavailable** or **—** offers **Refresh Pods Status** instead of changing the feature. If that command is turned off, the row offers **Open Extension Settings**.

## Troubleshooting

### CLI not installed

Open **Manage CLI** from Raycast or click **CLI not installed** on the widget. If you choose **Install with Homebrew**, keep Raycast running. Installation can take several minutes. Run your original command again afterward.

Already installed? Check **CLI Path** in the extension preferences. Leave it blank for automatic detection, or enter the full path to the executable. **Manage CLI** also suggests repairs for incomplete or unlinked Homebrew installs. After a repair, choose **Refresh**.

### Not connected or Multiple devices

Open **Bluetooth Settings** and connect just the pair you want to control. Pods Control won't choose between multiple compatible devices.

### Adaptive or Conversation Awareness is not supported

Check your model in the [compatibility matrix](https://github.com/raulgg/pods-control/blob/HEAD/docs/compatibility.md). If cycling fails, make sure your device supports at least two of the modes you selected.

### Off was not set

**Off was not set** means macOS did not confirm Off. Turn on **Off Listening Mode** in your device settings. If you do not want Off, clear it in **Modes to Cycle Through** and turn off **Set to Off**.

### Problems after a macOS update

Open **Manage CLI** to check for updates. If prompted, install Apple's developer tools and choose **Refresh**. For a Homebrew install, choose **Update with Homebrew**. For a source install, use **Copy Source Install Command** and run the command in Terminal.

## Report a bug

Report an extension issue in the [development repository](https://github.com/raulgg/raycast-extension-pods-control/issues). Report a CLI or device issue in the [pods-control repository](https://github.com/raulgg/pods-control/issues).

If the toast offers **Copy Error**, read the copied text before you include it. It can include output from the CLI.

## Privacy and security

The extension runs the CLI on your Mac and saves the last confirmed state and device name there so the widget can display them between reads.

**Manage CLI** uses Homebrew for installation and updates. For source installs, it checks GitHub for the latest release.

The CLI uses a private Apple audio API that can change with macOS updates. Review the CLI's [security and trust model](https://github.com/raulgg/pods-control/blob/HEAD/SECURITY.md) before installing it.
