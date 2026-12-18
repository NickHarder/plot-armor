/**
 * The on-device AI check (docs/ARCHITECTURE.md, "The image add-on"): it is offered only where
 * Chrome's Prompt API says its model is ready, never downloads the model itself, puts the picture
 * and the title to the model with its answers held to three words, and reads anything unexpected
 * as "could not tell". Chrome's model is not on the test machines, so a stand-in plays it.
 */
import { describe, expect, test } from "vitest";
import {
  answerFromReply,
  askWhetherPictureSpoils,
  hoverLineOf,
  languageModelOf,
  type OnDeviceAiSession,
  type OnDeviceLanguageModel,
  onDeviceAiAnswerSchema,
  onDeviceAiAvailabilityOf,
  questionAbout,
} from "../../src/addon/on-device-ai.ts";

/** What a stand-in model saw. */
interface StandInRecord {
  createCount: number;
  destroyCount: number;
  prompts: Parameters<OnDeviceAiSession["prompt"]>[];
}

/** Returns a stand-in for Chrome's LanguageModel that says this availability and this reply. */
function standInModel(
  availability: string,
  replyText: string | Error,
): { languageModel: OnDeviceLanguageModel; record: StandInRecord } {
  const record: StandInRecord = { createCount: 0, destroyCount: 0, prompts: [] };
  const languageModel: OnDeviceLanguageModel = {
    availability: async () => availability,
    create: async () => {
      record.createCount += 1;
      return {
        prompt: async (...promptArguments) => {
          record.prompts.push(promptArguments);
          if (replyText instanceof Error) throw replyText;
          return replyText;
        },
        destroy: () => {
          record.destroyCount += 1;
        },
      };
    },
  };
  return { languageModel, record };
}

const picture = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });

describe("whether the model can be asked", () => {
  test("a context without the Prompt API has none", async () => {
    expect(languageModelOf({})).toBeUndefined();
    expect(languageModelOf({ LanguageModel: { availability: 1 } })).toBeUndefined();
    expect(await onDeviceAiAvailabilityOf(undefined)).toBe("absent");
  });

  test("Chrome's states are passed on; anything else, or a failure, reads as unavailable", async () => {
    expect(await onDeviceAiAvailabilityOf(standInModel("available", "").languageModel)).toBe(
      "available",
    );
    expect(await onDeviceAiAvailabilityOf(standInModel("downloadable", "").languageModel)).toBe(
      "downloadable",
    );
    expect(await onDeviceAiAvailabilityOf(standInModel("readily", "").languageModel)).toBe(
      "unavailable",
    );
    const failingModel: OnDeviceLanguageModel = {
      availability: async () => {
        throw new Error("NotSupportedError");
      },
      create: async () => {
        throw new Error("never");
      },
    };
    expect(await onDeviceAiAvailabilityOf(failingModel)).toBe("unavailable");
  });
});

describe("asking about a picture", () => {
  test("the picture and the title go to the model, held to three answers", async () => {
    const { languageModel, record } = standInModel("available", '"spoiler"');
    expect(await askWhetherPictureSpoils(languageModel, picture, "Severance")).toBe("spoiler");
    const [messages, options] = record.prompts[0] ?? [];
    const content = messages?.[0]?.content ?? [];
    expect(content).toContainEqual({ type: "image", value: picture });
    expect(content).toContainEqual({ type: "text", value: questionAbout("Severance") });
    expect(options).toEqual({ responseConstraint: onDeviceAiAnswerSchema });
    expect(record.destroyCount).toBe(1);
  });

  test("a model that is not ready is never made, so nothing is downloaded from here", async () => {
    const { languageModel, record } = standInModel("downloadable", '"safe"');
    expect(await askWhetherPictureSpoils(languageModel, picture, "Severance")).toBe("unsure");
    expect(record.createCount).toBe(0);
  });

  test("a failing model answers unsure, and its session still ends", async () => {
    const { languageModel, record } = standInModel("available", new Error("out of memory"));
    expect(await askWhetherPictureSpoils(languageModel, picture, "Severance")).toBe("unsure");
    expect(record.destroyCount).toBe(1);
  });

  test("replies are read strictly", () => {
    expect(answerFromReply('"safe"')).toBe("safe");
    expect(answerFromReply("spoiler")).toBe("spoiler");
    expect(answerFromReply('"yes"')).toBe("unsure");
    expect(answerFromReply("It may be a spoiler")).toBe("unsure");
  });

  test("the hover card's lines name the title only for a spoiler", () => {
    expect(hoverLineOf("spoiler", "Severance")).toBe("On-device AI: likely a Severance spoiler");
    expect(hoverLineOf("safe", "Severance")).toBe("On-device AI: likely safe to show");
    expect(hoverLineOf("unsure", "Severance")).toBe("On-device AI could not tell");
  });
});
