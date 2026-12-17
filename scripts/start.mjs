import { cp } from "node:fs/promises";

process.env.PORT ||= "3001";
process.env.HOSTNAME = "127.0.0.1";
for (const dir of ["public", ".next/static"]) {
  await cp(dir, ".next/standalone/" + dir, { recursive: true });
}
await import("../.next/standalone/server.js");
