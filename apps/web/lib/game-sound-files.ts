export const soundKinds = ["music", "reels", "win"] as const;
export type SoundKind = (typeof soundKinds)[number];
export type SoundExtension = "mp3" | "ogg" | "wav" | "webm" | "m4a";

export type GameSoundSet = {
  music: string | null;
  reels: string | null;
  win: string | null;
};

export const emptyGameSounds: GameSoundSet = { music: null, reels: null, win: null };

export const GAME_SOUND_LIMIT = 4_000_000;

const mime: Record<SoundExtension, string> = {
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  webm: "audio/webm",
  m4a: "audio/mp4",
};

export function isSoundKind(value: string): value is SoundKind {
  return soundKinds.includes(value as SoundKind);
}

export function gameSoundPath(slug: string, kind: SoundKind, extension: SoundExtension) {
  return `${slug}/${kind}.${extension}`;
}

export function gameSoundPublicUrl(projectUrl: string, path: string, version: string) {
  const encoded = path.split("/").map((part) => encodeURIComponent(part)).join("/");
  return `${projectUrl.replace(/\/$/, "")}/storage/v1/object/public/game-sounds/${encoded}?v=${encodeURIComponent(version)}`;
}

export function soundMime(extension: SoundExtension) {
  return mime[extension];
}

export function sniffSound(bytes: Uint8Array, size: number): { extension: SoundExtension } | { error: string } {
  if (size <= 0 || size > GAME_SOUND_LIMIT) return { error: "El audio tiene que pesar hasta 4 MB." };
  const head = String.fromCharCode(...bytes.slice(0, 12));
  if (head.startsWith("OggS")) return { extension: "ogg" };
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WAVE") return { extension: "wav" };
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { extension: "webm" };
  if (head.startsWith("ID3") || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return { extension: "mp3" };
  if (head.slice(4, 8) === "ftyp") return { extension: "m4a" };
  return { error: "Usá un audio MP3, OGG, WAV, WEBM o M4A." };
}
