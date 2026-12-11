import { describe, expect, it } from "vitest";
import { ProjectNameTakenError } from "./types";
import { parseError } from "./parseError";

function response(status: number, body: string, statusText = "Nope") {
  return {
    status,
    statusText,
    text: async () => body,
  } as Response;
}

describe("parseError", () => {
  it("throws a name conflict, a detail string, and a message object", async () => {
    await expect(
      parseError(
        response(
          409,
          JSON.stringify({
            detail: {
              code: "project_name_conflict",
              conflicts: [{ reason: "display_name", display_name: "Fjord" }],
            },
          }),
        ),
      ),
    ).rejects.toBeInstanceOf(ProjectNameTakenError);

    await expect(parseError(response(400, JSON.stringify({ detail: "busy" })))).rejects.toThrow(
      "busy",
    );
    await expect(
      parseError(response(400, JSON.stringify({ detail: { message: "bad json" } }))),
    ).rejects.toThrow("bad json");
    await expect(parseError(response(500, "plain", "Server"))).rejects.toThrow(/plain|Server/);
  });
});
