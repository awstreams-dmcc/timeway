"use client";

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
import { InviteMemberModal } from "~/users/components/UserTable/InviteMemberModal";

type Role = "owner" | "admin" | "member";
type Member = { id: string; userId: number; name: string | null; email: string; role: Role };
type Invite = { id: string; email: string; role: Role; expiresAt: string };

export function MembersClient(props: {
  canManage: boolean;
  myRole: Role | null;
  currentUserId: number;
  members: Member[];
  invites: Invite[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [inviting, setInviting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const isOwner = props.myRole === "owner";
  const grantable: Role[] = isOwner ? ["owner", "admin", "member"] : ["admin", "member"];

  const act = async (id: string, fn: () => Promise<MemberActionResult>, okMsg: string) => {
    setBusyId(id);
    const r = await fn();
    setBusyId(null);
    if (r.ok) {
      showToast(okMsg, "success");
      startTransition(() => router.refresh());
    } else showToast(r.error, "error");
  };

  return (
    <div className="space-y-8">
      {props.canManage && (
        <div className="flex justify-end">
          <Button data-testid="invite-member" onClick={() => setInviting(true)}>
            Invite member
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

      <table className="w-full text-left text-sm" data-testid="members-table">
        <thead>
          <tr className="text-subtle border-subtle border-b">
            <th className="py-2">Name</th>
            <th>Email</th>
            <th>Role</th>
            {props.canManage && <th className="text-right">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {props.members.map((m) => {
            // An admin cannot touch an owner; the server enforces the same rule.
            const locked = !isOwner && m.role === "owner";
            return (
              <tr key={m.id} className="border-subtle border-b">
                <td className="py-2">{m.name || "—"}</td>
                <td>{m.email}</td>
                <td>
                  {props.canManage && !locked ? (
                    <select
                      aria-label={`Role for ${m.email}`}
                      className="border-default rounded-md border px-2 py-1"
                      value={m.role}
                      disabled={busyId === m.id}
                      onChange={(e) =>
                        act(m.id, () => changeMemberRoleAction(m.id, e.target.value), "Role updated")
                      }>
                      {(["owner", "admin", "member"] as Role[])
                        .filter((r) => grantable.includes(r) || r === m.role)
                        .map((r) => (
                          <option key={r} value={r} disabled={!grantable.includes(r)}>
                            {r}
                          </option>
                        ))}
                    </select>
                  ) : (
                    m.role
                  )}
                </td>
                {props.canManage && (
                  <td className="text-right">
                    {!locked && (
                      <Button
                        color="destructive"
                        size="sm"
                        disabled={busyId === m.id}
                        onClick={() => {
                          if (window.confirm(`Remove ${m.email} from the organization?`))
                            act(m.id, () => removeMemberAction(m.id), "Member removed");
                        }}>
                        Remove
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
          <h2 className="text-emphasis mb-2 text-base font-semibold">Pending invitations</h2>
          <table className="w-full text-left text-sm" data-testid="invites-table">
            <tbody>
              {props.invites.map((i) => (
                <tr key={i.id} className="border-subtle border-b">
                  <td className="py-2">{i.email}</td>
                  <td>{i.role}</td>
                  <td className="text-subtle">
                    {new Date(i.expiresAt) < new Date() ? "expired" : `expires ${i.expiresAt.slice(0, 10)}`}
                  </td>
                  {props.canManage && (
                    <td className="space-x-2 text-right">
                      <Button
                        color="secondary"
                        size="sm"
                        disabled={busyId === i.id || (!isOwner && i.role === "owner")}
                        onClick={() => act(i.id, () => resendInviteAction(i.id), "Invitation resent")}>
                        Resend
                      </Button>
                      <Button
                        color="minimal"
                        size="sm"
                        disabled={busyId === i.id || (!isOwner && i.role === "owner")}
                        onClick={() => act(i.id, () => revokeInviteAction(i.id), "Invitation revoked")}>
                        Revoke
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
