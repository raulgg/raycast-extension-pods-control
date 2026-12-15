export type CliListeningMode = "off" | "transparency" | "adaptive" | "noise-cancellation";

export type CliResult = "ok" | "error" | "no-op" | "interrupted";

export interface CliResourcePayload {
  result: Exclude<CliResult, "interrupted">;
  device: string | null;
  error?: string;
  listeningMode?: string | null;
  conversationAwareness?: string | null;
  supportedListeningModes?: string[];
}

export interface CliInterruptedPayload {
  result: "interrupted";
  signal: number;
  device?: string | null;
  listeningMode?: string | null;
  conversationAwareness?: string | null;
  supportedListeningModes?: string[];
}

export interface CliStatusDevice {
  device: string;
  isSelectedAudioOutput: boolean | null;
  /** The CLI leaves out a feature the device doesn't support. */
  listeningMode?: string | null;
  conversationAwareness?: string | null;
  errors?: Partial<Record<string, string>>;
}

export interface CliStatusPayload {
  result: "ok" | "error";
  error?: string;
  devices: CliStatusDevice[];
}

export type CliResourceOrInterruptedPayload = CliResourcePayload | CliInterruptedPayload;
