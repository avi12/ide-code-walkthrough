import path from "node:path";

/** Where Windows keeps a tool of its own, such as `tar.exe`: another of that name may come first on PATH. */
export function windowsTool(name: string) {
  return path.join(process.env["SystemRoot"] ?? String.raw`C:\Windows`, "System32", name);
}
