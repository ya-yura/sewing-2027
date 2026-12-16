import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../../app/api/dadata/party/route";

vi.mock("@/lib/redis", () => ({ authRedis: () => ({ eval: async () => 0 }) }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("прокси запрашивает только юридическое лицо и не передаёт клиенту ключ и лишние сведения", async () => {
  vi.stubEnv("DADATA_API_KEY", "test-token");
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ suggestions: [
    { value: "Цех", data: { inn: "1234567890", kpp: "123456789", address: { value: "Город" }, management: "лишнее" } },
  ] }));
  vi.stubGlobal("fetch", fetchMock);
  const response = await GET(new Request("http://localhost/api/dadata/party?inn=1234567890", { headers: { "x-real-ip": "::1" } }));
  expect(await response.json()).toEqual({ name: "Цех", kpp: "123456789", legalAddress: "Город" });
  expect(fetchMock.mock.calls[0]?.[1].headers.Authorization).toBe("Token test-token");
  expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toMatchObject({ query: "1234567890", type: "LEGAL" });
  expect((await GET(new Request("http://localhost/api/dadata/party?inn=123456789012"))).status).toBe(400);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
