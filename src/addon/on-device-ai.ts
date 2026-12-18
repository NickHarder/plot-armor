/**
 * The on-device AI check (docs/ARCHITECTURE.md, "The image add-on"): on a machine where Chrome's
 * built-in model (Gemini Nano, through the Prompt API) is ready, the hover card of a blurred
 * picture offers "Ask AI", which asks that model, on this device, whether the picture spoils the
 * blocked title, so a person can decide to show it without seeing it first. The model is never
 * downloaded here: only the add-on's popup offers that, on a click, as Chrome requires. Nothing
 * leaves the device; Chrome runs the model locally.
 */

/** What the model answers about a picture. */
export type OnDeviceAiAnswer = "spoiler" | "safe" | "unsure";

/** Whether the model can be used: Chrome's own states, and "absent" where the API is missing. */
export type OnDeviceAiAvailability =
  | "available"
  | "downloadable"
  | "downloading"
  | "unavailable"
  | "absent";

/** The options the model is asked with, the same for availability and for a session. */
export const onDeviceAiOptions = {
  expectedInputs: [{ type: "image" }, { type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
} as const;

/** The only answers the model may give: the Prompt API holds it to this schema. */
export const onDeviceAiAnswerSchema = {
  type: "string",
  enum: ["spoiler", "safe", "unsure"],
} as const;

/** The part of a Prompt API session this check uses. */
export interface OnDeviceAiSession {
  prompt(
    messages: readonly {
      role: "user";
      content: readonly ({ type: "text"; value: string } | { type: "image"; value: Blob })[];
    }[],
    options: { responseConstraint: typeof onDeviceAiAnswerSchema },
  ): Promise<string>;
  destroy(): void;
}

/** The part of the Prompt API's LanguageModel this check uses. */
export interface OnDeviceLanguageModel {
  availability(options: typeof onDeviceAiOptions): Promise<string>;
  create(
    options: typeof onDeviceAiOptions & {
      monitor?: (monitor: EventTarget) => void;
    },
  ): Promise<OnDeviceAiSession>;
}

/** Returns Chrome's LanguageModel in this context, or undefined where the Prompt API is missing. */
export function languageModelOf(scope: object): OnDeviceLanguageModel | undefined {
  const languageModel = (scope as { LanguageModel?: unknown }).LanguageModel;
  if (typeof languageModel !== "function" && typeof languageModel !== "object") return undefined;
  if (languageModel === null) return undefined;
  const candidate = languageModel as Partial<OnDeviceLanguageModel>;
  return typeof candidate.availability === "function" && typeof candidate.create === "function"
    ? (candidate as OnDeviceLanguageModel)
    : undefined;
}

/** Returns whether the model can be used here; any failure reads as unavailable. */
export async function onDeviceAiAvailabilityOf(
  languageModel: OnDeviceLanguageModel | undefined,
): Promise<OnDeviceAiAvailability> {
  if (languageModel === undefined) return "absent";
  try {
    const availability = await languageModel.availability(onDeviceAiOptions);
    return availability === "available" ||
      availability === "downloadable" ||
      availability === "downloading"
      ? availability
      : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Returns the question put to the model about a picture and a title. */
export function questionAbout(title: string): string {
  return [
    `You help someone avoid spoilers for "${title}", which they have not finished.`,
    `Look at the picture. Answer "spoiler" if it shows or tells a plot event of "${title}": a death,`,
    'a reveal, a twist, an ending, who wins or who returns. Answer "safe" if it shows only the cast,',
    `the setting, a poster, or nothing from "${title}". Answer "unsure" if you cannot tell.`,
  ].join(" ");
}

/** Returns the model's answer read from its reply; anything unexpected reads as unsure. */
export function answerFromReply(replyText: string): OnDeviceAiAnswer {
  let reply: unknown; // the constrained reply is a JSON string; anything else is unsure
  try {
    reply = JSON.parse(replyText);
  } catch {
    reply = replyText.trim().toLowerCase();
  }
  return reply === "spoiler" || reply === "safe" ? reply : "unsure";
}

/**
 * Asks the model whether a picture spoils a title, in a session of its own, ended after the
 * answer; any failure, or the model not ready, answers unsure.
 */
export async function askWhetherPictureSpoils(
  languageModel: OnDeviceLanguageModel | undefined,
  picture: Blob,
  title: string,
): Promise<OnDeviceAiAnswer> {
  if ((await onDeviceAiAvailabilityOf(languageModel)) !== "available" || !languageModel) {
    return "unsure";
  }
  let session: OnDeviceAiSession | undefined; // made inside the try, ended in the finally
  try {
    session = await languageModel.create(onDeviceAiOptions);
    const replyText = await session.prompt(
      [
        {
          role: "user",
          content: [
            { type: "text", value: questionAbout(title) },
            { type: "image", value: picture },
          ],
        },
      ],
      { responseConstraint: onDeviceAiAnswerSchema },
    );
    return answerFromReply(replyText);
  } catch {
    return "unsure";
  } finally {
    session?.destroy();
  }
}

/** Returns what the hover card says for an answer. */
export function hoverLineOf(answer: OnDeviceAiAnswer, title: string): string {
  if (answer === "spoiler") return `On-device AI: likely a ${title} spoiler`;
  if (answer === "safe") return "On-device AI: likely safe to show";
  return "On-device AI could not tell";
}
