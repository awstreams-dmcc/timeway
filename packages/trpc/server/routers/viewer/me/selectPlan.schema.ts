import { z } from "zod";

export const ZSelectPlanInputSchema = z.object({
  plan: z.enum(["free", "pro", "team"]),
});

export type TSelectPlanInputSchema = z.infer<typeof ZSelectPlanInputSchema>;
