"use client";

import { Button } from "@calcom/ui/components/button";
import { Dialog, DialogContent, DialogFooter } from "@calcom/ui/components/dialog";
import { TextField } from "@calcom/ui/components/form";
import { showToast } from "@calcom/ui/components/toast";
import { inviteMemberAction } from "app/(use-page-wrapper)/(main-nav)/members/actions";
import type { Dispatch } from "react";
import { useState } from "react";
import type { UserTableAction } from "./types";

type Props = {
  /** Legacy table wiring: closes through the table reducer. */
  dispatch?: Dispatch<UserTableAction>;
  onClose?: () => void;
  onInvited?: () => void;
  /** Roles the caller may grant (an admin cannot grant owner). */
  roles?: ("owner" | "admin" | "member")[];
};

/** TW-MEMBERS: invites a person by email; the server action checks owner/admin again and mails the link. */
export function InviteMemberModal(props: Props) {
  const roles = props.roles ?? ["admin", "member"];
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<string>("member");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => (props.onClose ? props.onClose() : props.dispatch?.({ type: "CLOSE_MODAL" }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await inviteMemberAction({ email, role });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    showToast(`Invitation sent to ${email.trim()}`, "success");
    props.onInvited?.();
    close();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent title="Invite a member" description="We email them a link that works for 7 days.">
        <div className="space-y-4">
          <TextField
            label="Email"
            type="email"
            name="invite-email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
          />
          <label className="text-emphasis block text-sm font-medium" htmlFor="invite-role">
            Role
            <select
              id="invite-role"
              className="border-default mt-1 block w-full rounded-md border px-3 py-2 text-sm"
              value={role}
              onChange={(e) => setRole(e.target.value)}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          {error && <p className="text-error text-sm">{error}</p>}
        </div>
        <DialogFooter showDivider>
          <Button color="secondary" onClick={close}>
            Cancel
          </Button>
          <Button loading={busy} disabled={!email.trim()} onClick={submit}>
            Send invite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
