"use client";

import { useLocale } from "@calcom/lib/hooks/useLocale";
import { Button } from "@calcom/ui/components/button";
import { showToast } from "@calcom/ui/components/toast";
import {
  changeMemberRoleAction,
  type MemberActionResult,
  removeMemberAction,
  resendInviteAction,
  revokeInviteAction,
} from "app/(use-page-wrapper)/(main-nav)/members/actions";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runAction } from "./safeAction";
import { InviteMemberModal } from "~/users/components/UserTable/InviteMemberModal";
import { SeatLine } from "./seat-line";

type Role = "owner" | "admin" | "member";
type Member = { id: string; userId: number; name: string | null; email: string; role: Role };
export type SeatsView = {
  allowance: number;
  accepted: number;
  extraSeats: number;
  extraSeatCents: number | null;
  extraMonthlyCents: number;
  upgradeTo: string | null;
};
const usd = (cents: number) => `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;
type Invite = { id: string; email: string; role: Role; expiresAt: string };

export function MembersClient(props: {
  canManage: boolean;
  myRole: Role | null;
  currentUserId: number;
  members: Member[];
  invites: Invite[];
  seats?: SeatsView | null;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [inviting, setInviting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const roleLabel = (r: Role) => t(`tw_role_${r}`);
  const isOwner = props.myRole === "owner";
  const grantable: Role[] = isOwner ? ["owner", "admin", "member"] : ["admin", "member"];

  const act = async (id: string, fn: () => Promise<MemberActionResult>, okMsg: string) => {
    setBusyId(id);
    const r = await runAction(fn, { stale: t("tw_app_updated_reload"), failed: t("something_went_wrong") });
    setBusyId(null);
    if (r.ok) {
      showToast(okMsg, "success");
      startTransition(() => router.refresh());
    } else showToast(r.error, "error");
  };

  return (
    <div className="space-y-8">
      {props.seats && (
        <div className="border-subtle rounded-md border p-3 text-sm" data-testid="seats-summary">
          <SeatLine seats={props.seats} t={t} />
          <span className="text-emphasis font-medium" data-testid="seats-usage">
            {t("tw_seats_usage", { count: props.seats.accepted, allowance: props.seats.allowance })}
          </span>
          {props.seats.extraSeatCents !== null && (
            <span className="text-subtle" data-testid="seats-price">
              {", "}
              {t("tw_seats_extra_price", { price: usd(props.seats.extraSeatCents) })}
            </span>
          )}
          {props.seats.extraSeats > 0 && props.seats.extraSeatCents !== null && (
            <p className="text-subtle mt-1" data-testid="seats-extra">
              {t("tw_seats_extra_now", {
                extra: props.seats.extraSeats,
                total: usd(props.seats.extraMonthlyCents),
              })}
            </p>
          )}
          {props.seats.upgradeTo && (
            <p className="mt-1">
              <a className="text-emphasis underline" href="/upgrade" data-testid="seats-upgrade">
                {t("tw_seats_upgrade")}
              </a>
            </p>
          )}
        </div>
      )}
      {props.canManage && (
        <div className="flex justify-end">
          <Button data-testid="invite-member" onClick={() => setInviting(true)}>
            {t("tw_invite_member")}
          </Button>
        </div>
      )}
      {inviting && (
        <InviteMemberModal
          roles={grantable}
          onClose={() => setInviting(false)}
          onInvited={() => startTransition(() => router.refresh())}
        />
      )}

      <table className="w-full text-start text-sm" data-testid="members-table">
        <thead>
          <tr className="text-subtle border-subtle border-b">
            <th className="py-2">{t("name")}</th>
            <th>{t("email")}</th>
            <th>{t("role")}</th>
            {props.canManage && <th className="text-end">{t("tw_actions")}</th>}
          </tr>
        </thead>
        <tbody>
          {props.members.map((m) => {
            // An admin cannot touch an owner; the server enforces the same rule.
            const locked = !isOwner && m.role === "owner";
            return (
              <tr key={m.id} className="border-subtle border-b">
                <td className="py-2">{m.name || m.email.split("@")[0]}</td>
                <td>{m.email}</td>
                <td>
                  {props.canManage && !locked ? (
                    <select
                      aria-label={t("tw_role_for", { email: m.email, interpolation: { escapeValue: false } })}
                      className="border-default rounded-md border px-2 py-1"
                      value={m.role}
                      disabled={busyId === m.id}
                      onChange={(e) =>
                        act(m.id, () => changeMemberRoleAction(m.id, e.target.value), t("tw_role_updated"))
                      }>
                      {(["owner", "admin", "member"] as Role[])
                        .filter((r) => grantable.includes(r) || r === m.role)
                        .map((r) => (
                          <option key={r} value={r} disabled={!grantable.includes(r)}>
                            {roleLabel(r)}
                          </option>
                        ))}
                    </select>
                  ) : (
                    roleLabel(m.role)
                  )}
                </td>
                {props.canManage && (
                  <td className="text-end">
                    {!locked && (
                      <Button
                        color="destructive"
                        size="sm"
                        disabled={busyId === m.id}
                        onClick={() => {
                          if (
                            window.confirm(
                              t("tw_remove_member_confirm", {
                                email: m.email,
                                interpolation: { escapeValue: false },
                              })
                            )
                          )
                            act(m.id, () => removeMemberAction(m.id), t("tw_member_removed"));
                        }}>
                        {t("tw_remove")}
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {props.invites.length > 0 && (
        <section>
          <h2 className="text-emphasis mb-2 text-base font-semibold">{t("tw_pending_invitations")}</h2>
          <table className="w-full text-start text-sm" data-testid="invites-table">
            <tbody>
              {props.invites.map((i) => (
                <tr key={i.id} className="border-subtle border-b">
                  <td className="py-2">{i.email}</td>
                  <td>{roleLabel(i.role)}</td>
                  <td className="text-subtle">
                    {new Date(i.expiresAt) < new Date()
                      ? t("tw_invite_expired")
                      : t("tw_invite_expires", { date: i.expiresAt.slice(0, 10) })}
                  </td>
                  {props.canManage && (
                    <td className="space-x-2 text-end">
                      <Button
                        color="secondary"
                        size="sm"
                        disabled={busyId === i.id || (!isOwner && i.role === "owner")}
                        onClick={() => act(i.id, () => resendInviteAction(i.id), t("tw_invitation_resent"))}>
                        {t("tw_resend")}
                      </Button>
                      <Button
                        color="minimal"
                        size="sm"
                        disabled={busyId === i.id || (!isOwner && i.role === "owner")}
                        onClick={() => act(i.id, () => revokeInviteAction(i.id), t("tw_invitation_revoked"))}>
                        {t("tw_revoke")}
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
