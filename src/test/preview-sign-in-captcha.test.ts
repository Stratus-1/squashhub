import { describe, expect, it } from "vitest";
import { skipPreviewCaptcha } from "@/lib/preview-sign-in-captcha";

const previews = [
  "id-preview--84cdc7bd-c950-4776-9fb1-c29f6232816d.lovable.app",
  "id-preview-6--84cdc7bd-c950-4776-9fb1-c29f6232816d.lovable.app",
  "id-preview-abc123--84cdc7bd-c950-4776-9fb1-c29f6232816d.lovable.app",
  "live--84cdc7bd-c950-4776-9fb1-c29f6232816d.workspace.lovable.app",
  "live--84cdc7bd-c950-4776-9fb1-c29f6232816d-thr_abc123.workspace.lovable.app",
  "preview--squashhub.workspace.gpt-eng.com",
  "project--84cdc7bd-c950-4776-9fb1-c29f6232816d-dev.lovable.app",
];

describe("temporary preview CAPTCHA exception", () => {
  it("skips only sign-in on recognised preview addresses", () => {
    for (const host of previews) expect(skipPreviewCaptcha(host, "sign-in"), host).toBe(true);
  });
  it("never skips registration, including preview member claims", () => {
    for (const host of previews) expect(skipPreviewCaptcha(host, "registration"), host).toBe(false);
  });
  it("retains CAPTCHA on published, local and lookalike addresses", () => {
    for (const host of [
      "squashhub.lovable.app", "squashhub.co.za", "riverside.squashhub.co.za",
      "project--84cdc7bd-c950-4776-9fb1-c29f6232816d.lovable.app",
      "id-preview--test.lovable.app.evil.example", "id-preview--test.example.com",
      "live--not-a-project.workspace.lovable.app", "localhost", "127.0.0.1",
    ]) expect(skipPreviewCaptcha(host, "sign-in"), host).toBe(false);
  });
});