# Pods Control glossary

## Device

**Device**:
The one pair of AirPods or Beats connected to the Mac that the extension controls. When several are connected, it is the one that is the audio output.
_Avoid_: pods, headphones, earbuds, "AirPods" when Beats are included too

**Compatible device**:
An AirPods or Beats model that the CLI can control.
_Avoid_: supported device

**Not connected**:
The state where no compatible device is connected to the Mac.
_Avoid_: no device, disconnected

**Multiple devices connected**:
The state where more than one compatible device is connected and none is confirmed as the audio output, so the extension does not know which one to control.
_Avoid_: ambiguous device

**Supported**:
Describes a listening mode or Conversation Awareness that the device's model and firmware can use.
_Avoid_: available, compatible

**Unavailable**:
The state where macOS does not currently expose a feature of the device.
_Avoid_: not supported (for this state)

## Features

**Feature**:
A setting on the device that the extension can read and change.
_Avoid_: control, listening setting, listening control

**Listening mode**:
The feature that determines how much outside sound the device lets through.
_Avoid_: noise control, noise mode, ANC mode

**Listening mode order**:
The sequence of listening modes used when cycling.

**Noise Cancellation**:
The listening mode that blocks outside sound.
_Avoid_: ANC, NC, noise cancelling

**Transparency**:
The listening mode that lets outside sound through.
_Avoid_: ambient, passthrough

**Adaptive**:
The listening mode that blends Noise Cancellation and Transparency based on the surroundings.
_Avoid_: Adaptive Audio, auto, automatic

**Off**:
The listening mode with neither Noise Cancellation nor Transparency.
_Avoid_: disabled, none

**Off Listening Mode**:
Apple's device setting that, when on, includes Off among the device's listening modes.
_Avoid_: Off allowed, Off enabled, noise control options

**Conversation Awareness**:
The feature that lowers media volume when the user starts speaking.
_Avoid_: Conversational Awareness, CA (except in the compact status subtitle)

**Confirmed state**:
The value of a feature as macOS reports it after a read or a change.
_Avoid_: current state, requested state

**Last confirmed state**:
The most recent confirmed state of a feature, even if a later read failed.
_Avoid_: stale state, cached state, old state, saved state

**Status record**:
What the extension saves after it reads the device: its name, when the latest read finished, whether that read found Not connected or Multiple devices connected, and the last confirmed state and latest read outcome of each feature.
_Avoid_: store, cache

**Set**:
To change a feature to a specific value.
_Avoid_: apply, switch, enable, disable

## Commands

**Control command**:
A command that changes a feature.

**Set command**:
A command that sets a specific listening mode.
_Avoid_: fixed-mode command

**Cycle**:
To advance to the next enabled listening mode the device supports.
_Avoid_: rotate, switch

**Enabled listening mode**:
A listening mode the user includes in cycling.
_Avoid_: cycle mode, selected mode, preferred mode, checked mode

**Toggle**:
To change Conversation Awareness to the opposite of its confirmed state.
_Avoid_: switch, flip

## Subtitles

**Subtitle**:
The text Raycast shows next to a command.

**Feature subtitle**:
A subtitle showing the confirmed state of one feature.
_Avoid_: control subtitle

**Status subtitle**:
A subtitle summarizing the device's features.
_Avoid_: combined subtitle

**Default subtitle**:
The subtitle used when a command has no confirmed state to display.

**Status refresh**:
A status read that updates the command subtitles and the Pods Status widget.
_Avoid_: refresh (alone), status update, sync

## Widget

**Pods Status widget**:
The Raycast widget that shows the device's confirmed listening mode and Conversation Awareness.
_Avoid_: Status widget, device widget, Pods widget, Status template (Raycast's Status template is a kind of card, not this widget)

**Card**:
What the Pods Status widget shows in Root Search.
_Avoid_: tile, panel

**Widget refresh**:
One run of the Pods Status widget by Raycast, which updates its card.
_Avoid_: refresh (alone), widget run, widget update

## CLI

**CLI**:
The pods-control CLI, the command-line tool the extension runs to talk to the device.
_Avoid_: Pods Control CLI, helper, binary

**Status read**:
One `status` call to the CLI, which returns the device's name and all its features.

**CLI Path**:
The extension preference that points to the CLI and replaces automatic detection.
_Avoid_: custom path, configured path

**CLI setup**:
Detecting, installing, updating, or repairing the CLI.
_Avoid_: onboarding, installation (for the whole process)

**Install method**:
How the CLI was installed: a Homebrew install or a source install.

**Homebrew install**:
A CLI installation managed by Homebrew.

**Source install**:
A CLI built from source on the Mac rather than owned by Homebrew.
_Avoid_: manual install, manual CLI

**Minimum CLI version**:
The oldest CLI version the extension works with.
_Avoid_: required version

**Latest release**:
The newest published CLI version reported for an install method.
_Avoid_: latest version, newest version

## Repositories

**Development repository**:
The repository `raulgg/raycast-extension-pods-control`, where the extension is developed and tested.
_Avoid_: Pods Control Raycast extension repository, extension repository, this repository

**Store repository**:
The repository `raycast/extensions`, which the Raycast Store publishes from.
_Avoid_: Raycast extensions repository, Raycast's repository, upstream
