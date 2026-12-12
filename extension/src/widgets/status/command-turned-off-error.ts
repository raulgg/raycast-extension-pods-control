// Raycast rejects a launch of a turned-off command with "No enabled command: <owner>/<extension>/<command>".
export function isCommandTurnedOffError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("No enabled command:");
}
