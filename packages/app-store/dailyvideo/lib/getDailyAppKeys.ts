import { z } from "zod";

import getAppKeysFromSlug from "../../_utils/getAppKeysFromSlug";
import { isDailyEnabled } from "./isDailyEnabled";

const dailyAppKeysSchema = z.object({
  api_key: z.string(),
  scale_plan: z.string().default("false"),
});

export const getDailyAppKeys = async () => {
  if (!isDailyEnabled()) {
    throw new Error("Daily video provider is disabled (DAILY_PROVIDER_ENABLED is not true)");
  }
  const appKeys = await getAppKeysFromSlug("daily-video");
  return dailyAppKeysSchema.parse(appKeys);
};
