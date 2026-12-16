import { expect, it, vi } from "vitest";
import { GET } from "../../app/api/health/route";
import { checkHealth } from "@/lib/health";

vi.mock("@/lib/health", () => ({ checkHealth: vi.fn() }));

it.each([
  { postgres: true, redis: true, code: 200 },
  { postgres: true, redis: false, code: 503 },
  { postgres: false, redis: true, code: 503 },
  { postgres: false, redis: false, code: 503 },
])("GET /api/health возвращает $code при postgres=$postgres, redis=$redis", async ({ postgres, redis, code }) => {
  const status = code === 200 ? "ok" : "error";
  vi.mocked(checkHealth).mockResolvedValue({ status, postgres, redis });
  const response = await GET();
  expect(response.status).toBe(code);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ status, postgres, redis });
});
