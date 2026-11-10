import { installGlic } from "@/lib/glic-live.ts";
import { defineBackground } from "#imports";

export default defineBackground(() => {
  installGlic();
});
