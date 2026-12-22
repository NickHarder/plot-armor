/**
 * What the two promo scripts share (scripts/make_promo_trailer.ts for Plot Armor,
 * scripts/make_addon_promo.ts for Plot Armor Images) on top of the family's stage
 * (scripts/family_stage.ts): a cut and its scenes, the timing of the typed post, the music's plan,
 * and the places page shots take on a stage. Nothing here opens a browser, so the unit tests can
 * check it.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beatSeconds, type MusicPlan } from "./family_music.ts";
import { type Filming, stills } from "./family_stage.ts";

/** When a scene starts and ends, in seconds from the video's start. */
export type SceneSpan = readonly [startSeconds: number, endSeconds: number];

/** One cut of a promo: its scenes, its stage, its scale and its file. */
export interface PromoCut<SceneName extends string> {
  readonly fileName: string;
  readonly totalSeconds: number;
  readonly upright: boolean;
  /** Device pixels per stage pixel. */
  readonly scale: number;
  /** When the subtract blade starts, in seconds from the video's start. */
  readonly subtractSeconds: number;
  /** Each scene's span; a scene the cut leaves out is absent. */
  readonly sceneSeconds: Partial<Record<SceneName, SceneSpan>>;
}

/** The sizes and lengths of a promo's three cuts: the trailer, the wide short, the upright short. */
export const cutFormats = {
  trailer: { fileName: "promo-trailer.mp4", totalSeconds: 30, upright: false, scale: 1.5 },
  wideShort: { fileName: "promo-video.mp4", totalSeconds: 15, upright: false, scale: 1 },
  uprightShort: { fileName: "promo-short.mp4", totalSeconds: 15, upright: true, scale: 1.5 },
} as const;

/** What the hook's post says; it stops at the character's name, so the trailer spoils nothing. */
export const hookText = "No spoilers, but in the finale, Rhaenyra";
const spoiledName = "Rhaenyra";

/**
 * When each character of the hook's post appears: the words before the name evenly, a hesitation,
 * then the name, its last letter at the end.
 *
 * @param lastCharacterSeconds - When the last letter of the name appears.
 */
export function typingSchedule(lastCharacterSeconds: number): number[] {
  const nameStart = hookText.indexOf(spoiledName);
  const firstCharacterSeconds = 0.1;
  const lastWordSeconds = lastCharacterSeconds * 0.7;
  const nameStartSeconds = lastCharacterSeconds * 0.8;
  return [...hookText].map((_character, characterIndex) =>
    characterIndex < nameStart
      ? firstCharacterSeconds +
        (characterIndex * (lastWordSeconds - firstCharacterSeconds)) / (nameStart - 1)
      : nameStartSeconds +
        ((characterIndex - nameStart) * (lastCharacterSeconds - nameStartSeconds)) /
          (spoiledName.length - 1),
  );
}

/**
 * The music of a cut: A minor under the problem, C major from the fix, the family's sting on the
 * blade, and a held C major chord under the end card.
 */
export function musicPlanOf(cut: PromoCut<string>): MusicPlan {
  const closeSeconds = cut.sceneSeconds.close?.[0] ?? cut.totalSeconds;
  return {
    totalSeconds: cut.totalSeconds,
    problemSeconds: 0,
    fixSeconds: Math.ceil((cut.subtractSeconds + 0.6) / beatSeconds) * beatSeconds,
    closeSeconds,
    subtractSeconds: cut.subtractSeconds,
    problemChords: [
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
      [52, 56, 59],
    ],
    grooveChords: [
      [60, 64, 67],
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
    ],
    closingChord: [60, 64, 67],
  };
}

/** A box on a page or on the stage, in CSS pixels. */
export interface PixelBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where a shot of a page sits on the stage: the part of it shown, its corner and its scale. */
export interface ShotPlace {
  readonly crop: PixelBox;
  readonly left: number;
  readonly top: number;
  readonly scale: number;
}

/** A point of the page, moved onto the stage. */
export function onStage(point: { x: number; y: number }, place: ShotPlace) {
  return {
    x: place.left + (point.x - place.crop.x) * place.scale,
    y: place.top + (point.y - place.crop.y) * place.scale,
  };
}

/** The box a placed shot covers on the stage, as the subtract stroke asks for it. */
export function stageBoxOf(place: ShotPlace) {
  return {
    left: place.left,
    top: place.top,
    width: place.crop.width * place.scale,
    height: place.crop.height * place.scale,
  };
}

/** A PNG as a data address. */
export function pngAddress(pngBytes: Buffer): string {
  return `data:image/png;base64,${pngBytes.toString("base64")}`;
}

/** A shot's width in CSS pixels: half its device pixels, since every shot is taken at twice. */
export function shotWidthOf(shot: Buffer): number {
  return shot.readUInt32BE(16) / 2;
}

/**
 * A shot of a page, cropped and scaled to its place, in a window with rounded corners.
 *
 * @param extraStyle - More CSS for the window, such as `opacity:0`.
 */
export function shotWindowHtml(
  id: string,
  shot: Buffer,
  place: ShotPlace,
  extraStyle = "",
): string {
  const { left, top, width, height } = stageBoxOf(place);
  return `<div class="at window" id="${id}" style="left:${left}px;top:${top}px;width:${width}px;
    height:${height}px;${extraStyle}"><img id="${id}-picture" alt="" src="${pngAddress(shot)}"
    style="position:absolute;left:${-place.crop.x * place.scale}px;top:${-place.crop.y * place.scale}px;
    width:${shotWidthOf(shot) * place.scale}px"></div>`;
}

/** Keeps a page shot, and saves it when a directory for stills is given. */
export function keptShot(name: string, shot: Buffer, stillsDirectory: string | undefined): Buffer {
  if (stillsDirectory !== undefined) {
    mkdirSync(stillsDirectory, { recursive: true });
    writeFileSync(join(stillsDirectory, `shot-${name}.png`), shot);
  }
  return shot;
}

/** Saves two stills of every scene of a cut, to check it without encoding it. */
export async function saveStills(
  cut: PromoCut<string>,
  filming: Filming,
  stillsDirectory: string,
): Promise<void> {
  const moments = Object.entries(cut.sceneSeconds).flatMap(([sceneName, span]) => {
    if (span === undefined) return [];
    const [startSeconds, endSeconds] = span;
    return [
      { name: `${sceneName}-a`, seconds: startSeconds + (endSeconds - startSeconds) * 0.45 },
      { name: `${sceneName}-b`, seconds: endSeconds - 0.2 },
    ];
  });
  const pictures = await stills(
    filming,
    moments.map((moment) => moment.seconds),
  );
  pictures.forEach((picture, pictureIndex) => {
    const stillName = `${cut.fileName}-${pictureIndex}-${moments[pictureIndex]?.name}.png`;
    writeFileSync(join(stillsDirectory, stillName), picture);
  });
}
