// Type guards for the model types: a value that passes is exactly what the smart constructors would build.
import { createGuard } from "@/shared/src/guard.ts";
import {
  areaNameSchema,
  chatTurnSchema,
  lineNumberSchema,
  lineRangeSchema,
  projectPathSchema,
  relianceSchema,
  walkthroughSchema,
  walkthroughStepSchema
} from "@/shared/src/model.ts";

export const isLineNumber = createGuard(lineNumberSchema);
export const isLineRange = createGuard(lineRangeSchema);
export const isProjectPath = createGuard(projectPathSchema);
export const isAreaName = createGuard(areaNameSchema);
export const isReliance = createGuard(relianceSchema);
export const isWalkthroughStep = createGuard(walkthroughStepSchema);
export const isWalkthrough = createGuard(walkthroughSchema);
export const isChatTurn = createGuard(chatTurnSchema);
