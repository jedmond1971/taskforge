import { describe, expect, it } from "vitest";
import { actionErrorMessage } from "@/lib/action-error";

describe("actionErrorMessage", () => {
  it("keeps a real message", () => {
    expect(actionErrorMessage(new Error("Status name already exists"), "Failed")).toBe("Status name already exists");
  });

  it("replaces the production-redacted Server Action message", () => {
    const redacted = new Error(
      "An error occurred in the Server Components render. The specific message is omitted in production builds to avoid leaking sensitive details."
    );
    expect(actionErrorMessage(redacted, "Failed to create")).toBe("Failed to create");
  });

  it("falls back for non-errors and empty messages", () => {
    expect(actionErrorMessage("boom", "Failed")).toBe("Failed");
    expect(actionErrorMessage(new Error(""), "Failed")).toBe("Failed");
    expect(actionErrorMessage(undefined, "Failed")).toBe("Failed");
  });
});
