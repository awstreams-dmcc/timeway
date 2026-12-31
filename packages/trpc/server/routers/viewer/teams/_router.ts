import {
  addMembers,
  createTeam,
  listAddableMembers,
  listMyTeams,
  TeamsError,
} from "@calcom/features/tw-teams/teams";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import authedProcedure from "../../../procedures/authedProcedure";
import { router } from "../../../trpc";

const teamIdInput = z.object({ teamId: z.number().int().positive() });

async function wrap<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof TeamsError) {
      const code = e.code === "CONFLICT" ? "CONFLICT" : e.code;
      throw new TRPCError({ code, message: e.message });
    }
    throw e;
  }
}

export const teamsRouter = router({
  list: authedProcedure.query(({ ctx }) => wrap(() => listMyTeams(ctx.prisma, ctx.user.id))),
  create: authedProcedure
    .input(z.object({ name: z.string().trim().min(1).max(100), slug: z.string().trim().max(100).optional() }))
    .mutation(({ ctx, input }) => wrap(() => createTeam(ctx.prisma, ctx.user.id, input))),
  addableMembers: authedProcedure
    .input(teamIdInput)
    .query(({ ctx, input }) => wrap(() => listAddableMembers(ctx.prisma, ctx.user.id, input.teamId))),
  addMembers: authedProcedure
    .input(teamIdInput.extend({ userIds: z.array(z.number().int().positive()).min(1).max(200) }))
    .mutation(({ ctx, input }) =>
      wrap(() => addMembers(ctx.prisma, ctx.user.id, input.teamId, input.userIds))
    ),
});
