"use client";

import { useState } from "react";

import { useLocale } from "@calcom/lib/hooks/useLocale";
import { trpc } from "@calcom/trpc/react";
import { Button } from "@calcom/ui/components/button";
import { translateTwError } from "@lib/tw-error-i18n";
import { showToast } from "@calcom/ui/components/toast";

type Team = {
  id: number;
  name: string;
  slug: string | null;
  canManage: boolean;
  members: { userId: number; name: string | null; email: string; role: string }[];
};

function AddMembers({ team, onDone }: { team: Team; onDone: () => void }) {
  const { t } = useLocale();
  const [picked, setPicked] = useState<number[]>([]);
  const addable = trpc.viewer.teams.addableMembers.useQuery({ teamId: team.id });
  const add = trpc.viewer.teams.addMembers.useMutation({
    onSuccess: () => {
      showToast(t("success"), "success");
      setPicked([]);
      onDone();
    },
    onError: (e) => showToast(translateTwError(t, e.message), "error"),
  });
  if (addable.isPending) return <p className="text-subtle text-sm">{t("loading")}</p>;
  if (!addable.data?.length) return <p className="text-subtle text-sm">{t("tw_team_everyone_added")}</p>;
  return (
    <div className="mt-3" data-testid={`team-${team.id}-add-members`}>
      <ul className="stack-y-1">
        {addable.data.map((m) => (
          <li key={m.userId}>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={picked.includes(m.userId)}
                onChange={(e) =>
                  setPicked((p) => (e.target.checked ? [...p, m.userId] : p.filter((x) => x !== m.userId)))
                }
              />
              <span>{m.name || m.email}</span>
              <span className="text-subtle">{m.email}</span>
            </label>
          </li>
        ))}
      </ul>
      <Button
        className="mt-3"
        disabled={!picked.length}
        loading={add.isPending}
        onClick={() => add.mutate({ teamId: team.id, userIds: picked })}>
        {t("add_members")}
      </Button>
    </div>
  );
}

function TeamCard({ team, onChanged }: { team: Team; onChanged: () => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <div className="border-subtle rounded-md border p-4" data-testid={`team-${team.id}`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-emphasis font-semibold">{team.name}</h3>
          <p className="text-subtle text-sm">
            {team.members.length} {t("members")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button color="secondary" href={`/event-types?teamId=${team.id}`}>
            {t("event_types_page_title")}
          </Button>
          {team.canManage ? (
            <Button color="secondary" onClick={() => setOpen((o) => !o)}>
              {t("add_members")}
            </Button>
          ) : null}
        </div>
      </div>
      <ul className="text-default mt-3 text-sm">
        {team.members.map((m) => (
          <li key={m.userId}>
            {m.name || m.email}{" "}
            <span className="text-subtle">
              ({t(`tw_role_${m.role.toLowerCase()}`, { defaultValue: m.role.toLowerCase() })})
            </span>
          </li>
        ))}
      </ul>
      {open ? (
        <AddMembers
          team={team}
          onDone={() => {
            onChanged();
          }}
        />
      ) : null}
    </div>
  );
}

export function TeamsList() {
  const { t } = useLocale();
  const utils = trpc.useUtils();
  const teams = trpc.viewer.teams.list.useQuery();
  if (teams.isPending) return <p className="text-subtle text-sm">{t("loading")}</p>;
  if (teams.error) return <p className="text-error text-sm">{translateTwError(t, teams.error.message)}</p>;
  if (!teams.data.length) {
    return (
      <div className="border-subtle rounded-md border p-6 text-center" data-testid="teams-empty">
        <p className="text-default mb-3">{t("no_teams")}</p>
        <Button href="/settings/teams/new">{t("create_team")}</Button>
      </div>
    );
  }
  return (
    <div className="stack-y-4" data-testid="teams-list">
      {teams.data.map((tm) => (
        <TeamCard key={tm.id} team={tm} onChanged={() => utils.viewer.teams.list.invalidate()} />
      ))}
    </div>
  );
}

export function TeamsCTA() {
  const { t } = useLocale();
  return (
    <div className="flex gap-2">
      <Button color="secondary" href="/members" data-testid="teams-invite-member">
        {t("tw_invite_member")}
      </Button>
      <Button href="/settings/teams/new" data-testid="new-team-button">
        {t("new_team")}
      </Button>
    </div>
  );
}

export function NewTeamForm() {
  const { t } = useLocale();
  const [name, setName] = useState("");
  const utils = trpc.useUtils();
  const create = trpc.viewer.teams.create.useMutation({
    onSuccess: async () => {
      await utils.viewer.teams.list.invalidate();
      window.location.assign("/teams");
    },
    onError: (e) => showToast(translateTwError(t, e.message), "error"),
  });
  return (
    <form
      className="stack-y-4 max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) create.mutate({ name });
      }}>
      <label className="block">
        <span className="text-emphasis mb-1 block text-sm font-medium">{t("team_name")}</span>
        <input
          data-testid="team-name-input"
          className="border-default bg-default text-emphasis w-full rounded-md border px-3 py-2 text-sm"
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="flex gap-2">
        <Button
          type="submit"
          loading={create.isPending}
          disabled={!name.trim()}
          data-testid="create-team-submit">
          {t("create_team")}
        </Button>
        <Button color="secondary" href="/teams">
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
