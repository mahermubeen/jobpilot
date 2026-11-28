import { beforeEach, describe, expect, it, vi } from "vitest";

const completeJson = vi.fn();
vi.mock("@/lib/ai/provider", () => ({ completeJson: (...args: unknown[]) => completeJson(...args) }));

import { answerFormFields } from "@/lib/ai/form-answers";
import { factsText, MAX_EXPERIENCE_NOTES } from "@/lib/apply/resolve";
import type { FormField } from "@/lib/apply/answers";
import { defaultSettings } from "@/lib/settings";
import { emptyProfile } from "@/lib/cv/types";

const facts = { ...defaultSettings.applyFacts, city: "Springfield", country: "Exampleland" };
const job = { company: "Globex", role: "Data Engineer", location: null, description: "Snowflake, dbt", cover: null };
const field = (id: string, label: string, type: FormField["type"]): FormField => ({ id, label, type, required: true });

describe("factsText experience notes", () => {
  it("adds the notes when set", () => {
    const text = factsText({ ...facts, experienceNotes: "  BigQuery: partitioned tables for reporting  " });
    expect(text).toContain("Other experience, in the candidate's own words:\nBigQuery: partitioned tables for reporting");
  });

  it("leaves them out when empty or missing", () => {
    expect(factsText({ ...facts, experienceNotes: "   " })).not.toContain("Other experience");
    const old = { ...facts } as Partial<typeof facts>;
    delete old.experienceNotes;
    expect(factsText(old as typeof facts)).not.toContain("Other experience");
  });

  it("caps very long notes", () => {
    const text = factsText({ ...facts, experienceNotes: "x".repeat(MAX_EXPERIENCE_NOTES * 3) });
    expect(text.match(/x{100,}/)?.[0].length).toBe(MAX_EXPERIENCE_NOTES);
  });

  it("defaults to empty notes for settings saved before the field existed", () => {
    expect(defaultSettings.applyFacts.experienceNotes).toBe("");
  });
});

describe("answerFormFields prompt", () => {
  beforeEach(() => {
    completeJson.mockReset();
    completeJson.mockResolvedValue({});
  });

  const promptFor = (tier: string) => completeJson.mock.calls.find((c) => c[1] === tier)?.[0] as string;

  it("tells the writing model to always answer open skill questions, without hedging", async () => {
    const fields = [field("q1", "What's your experience with Snowflake, Redshift, or BigQuery?", "textarea"), field("q2", "Years of experience", "number")];
    await answerFormFields({ profile: emptyProfile, job, saved: [], fields, facts: "Other experience, in the candidate's own words:\nBigQuery: reporting" });
    const open = promptFor("write");
    expect(open).toContain("is never null: always answer it");
    expect(open).toContain("Never write hedges");
    expect(open).toContain("at most 50 words");
    expect(open).toContain("Never claim that a named employer or project used a tool");
    expect(open).toContain("BigQuery: reporting");
  });

  it("keeps short and fact questions null when unknown", async () => {
    await answerFormFields({ profile: emptyProfile, job, saved: [], fields: [field("q2", "Years of experience", "number")] });
    const short = promptFor("score");
    expect(short).toContain("For facts, a null is always better than a guess.");
    expect(short).not.toContain("is never null");
    expect(completeJson).toHaveBeenCalledTimes(1);
  });
});
