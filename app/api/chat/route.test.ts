import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/chat/route";

function post(body: unknown): Request {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/chat", () => {
  it("rejects invalid JSON", async () => {
    const res = await POST(post("{not json"));
    expect(res.status).toBe(400);
  });

  it("rejects a body missing sessionId/message", async () => {
    const res = await POST(post({ message: "hi" }));
    expect(res.status).toBe(400);
  });

  it("answers a valid deposit question", async () => {
    const res = await POST(post({ sessionId: "route-test-1", message: "How long to return my security deposit?" }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.issue).toBe("security_deposit");
    expect(data.answer).toContain("21 calendar days");
    expect(data.citations.some((c: { section?: string }) => c.section === "CIV-1950.5")).toBe(true);
    expect(data.currentAsOf).toBeTruthy();
  });
});
