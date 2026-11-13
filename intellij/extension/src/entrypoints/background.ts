import { defineBackground } from "#imports";
import { installGlic } from "@/lib/glic-live.ts";

export default defineBackground(() => {
  installGlic();
});
