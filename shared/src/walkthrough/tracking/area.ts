import { brand } from "@/shared/src/brand.ts";
import type { MessageKey } from "@/shared/src/i18n/catalogs.ts";
import type { AreaName, ProjectPath } from "@/shared/src/model.ts";
import { AREA_NAME_LIMIT } from "@/shared/src/model.ts";

/** The common parts of a system, which a step's area is inferred from when the agent names none. */
export const AREAS = ["frontend", "backend", "shared", "data", "infra", "tooling"] as const;
export type Area = (typeof AREAS)[number];

export const AREA_LABELS: Readonly<Record<Area, string>> = {
  frontend: "Frontend",
  backend: "Backend",
  shared: "Shared",
  data: "Data",
  infra: "Infra",
  tooling: "Tooling"
};

/** The catalog key of each area's display label; read it with `t`. `AREA_LABELS` stays the English names an agent is told and matched on. */
export const AREA_LABEL_KEYS = {
  frontend: "area_frontend",
  backend: "area_backend",
  shared: "area_shared",
  data: "area_data",
  infra: "area_infra",
  tooling: "area_tooling"
} as const satisfies Record<Area, MessageKey>;

export const MAX_AREA_NAME_LENGTH = AREA_NAME_LIMIT;

const FOLDER_SEGMENTS: Readonly<Record<Area, ReadonlySet<string>>> = {
  frontend: new Set(["frontend", "front", "client", "web", "ui", "views", "components", "pages"]),
  backend: new Set(["backend", "back", "server", "api", "services", "controllers", "routes"]),
  shared: new Set(["shared", "common", "core", "lib", "libs", "packages", "model", "models"]),
  data: new Set(["db", "database", "migrations", "schema", "prisma", "sql"]),
  infra: new Set(["infra", "deploy", "docker", "k8s", "terraform", ".github", "ci"]),
  tooling: new Set(["scripts", "tools", "build", "gradle", "config"])
};
const FRONTEND_EXTENSIONS: ReadonlySet<string> = new Set([
  "svelte",
  "vue",
  "tsx",
  "jsx",
  "css",
  "scss",
  "html",
  "astro"
]);
const FOLDER_PRIORITY: readonly Area[] = ["infra", "data", "frontend", "backend", "tooling", "shared"];
const ROOT_FOLDERS: ReadonlySet<string> = new Set(["src", "source", "main", "kotlin", "java", "app", "lib", "libs"]);

export function areaById(id: string | undefined) {
  const wanted = id?.trim().toLowerCase();
  return AREAS.find(area => area === wanted);
}

function extensionOf(fileName: string) {
  return fileName.slice(fileName.lastIndexOf(".") + 1 || fileName.length);
}

/** The area the path's folders and extension suggest; undefined when nothing does. */
export function inferArea(file: ProjectPath) {
  const segments = file.toLowerCase().split("/");
  const folders = new Set(segments.slice(0, -1));
  const byFolder = FOLDER_PRIORITY.find(area => [...folders].some(folder => FOLDER_SEGMENTS[area].has(folder)));
  const isMarkup = FRONTEND_EXTENSIONS.has(extensionOf(segments.at(-1) ?? ""));
  return (byFolder ?? (isMarkup ? "frontend" : undefined)) satisfies Area | undefined;
}

/** The text trimmed and cut to {@link MAX_AREA_NAME_LENGTH}; blank is never an area name. */
export function areaName(text: string | undefined) {
  const cut = text?.trim().slice(0, MAX_AREA_NAME_LENGTH);
  return (cut === undefined || cut === "" ? undefined : brand<AreaName>(cut)) satisfies AreaName | undefined;
}

/** The common area an area name names (for its colour); undefined for a project's own part. */
export function knownArea(name: AreaName) {
  return AREAS.find(area => AREA_LABELS[area].toLowerCase() === name.toLowerCase());
}

function capitalized(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function folderName(file: ProjectPath) {
  const folders = file.split("/").slice(0, -1);
  const folder = folders.find(candidate => !ROOT_FOLDERS.has(candidate.toLowerCase())) ?? folders.at(-1);
  const words = folder?.split(".")[0]?.replaceAll("-", " ").replaceAll("_", " ");
  return areaName(words === undefined ? undefined : capitalized(words));
}

/** A common area by the path, else the folder the file lives under (past `src` and the like), else nothing. */
export function inferredAreaName(file: ProjectPath) {
  const common = inferArea(file);
  return (common === undefined ? folderName(file) : areaName(AREA_LABELS[common])) satisfies AreaName | undefined;
}
