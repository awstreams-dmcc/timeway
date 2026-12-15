"use client";

import type { WaEventSettings } from "@calcom/features/tw-whatsapp/settings";
import { Button } from "@calcom/ui/components/button";
import { showToast } from "@calcom/ui/components/toast";
import {
  saveEventWhatsappSettingsAction,
  saveOrgSenderAction,
} from "app/(use-page-wrapper)/(main-nav)/workflows/actions";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type EventRow = { id: number; title: string; slug: string; settings: WaEventSettings };
type Sender = {
  mode: "shared" | "own";
  phoneNumberId: string | null;
  displayNumber: string | null;
  verified: boolean;
  numbers: { id: string; display: string }[];
};

const toHours = (m: number) => (m % 60 === 0 ? `${m / 60} h` : `${m} min`);

function SenderCard({ sender, isAdmin }: { sender: Sender; isAdmin: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [mode, setMode] = useState<"shared" | "own">(sender.mode);
  const [numberId, setNumberId] = useState(sender.phoneNumberId ?? sender.numbers[0]?.id ?? "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const r = await saveOrgSenderAction(mode === "own" ? { mode, phoneNumberId: numberId } : { mode });
    setBusy(false);
    if (r.ok) {
      showToast("Sender saved", "success");
      start(() => router.refresh());
    } else showToast(r.error, "error");
  };

  return (
    <section className="border-subtle rounded-xl border p-4 sm:p-6" data-testid="wa-sender">
      <h2 className="text-emphasis text-base font-semibold">Sender number</h2>
      <p className="text-subtle mb-4 text-sm">Which WhatsApp number your reminders come from.</p>
      <div className="stack-y-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="wa-sender-mode"
            data-testid="wa-sender-shared"
            checked={mode === "shared"}
            disabled={!isAdmin}
            onChange={() => setMode("shared")}
          />
          Shared Timeway number
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="wa-sender-mode"
            data-testid="wa-sender-own"
            checked={mode === "own"}
            disabled={!isAdmin || sender.numbers.length === 0}
            onChange={() => setMode("own")}
          />
          My own verified Whatsaff number
        </label>
        {mode === "own" && (
          <select
            className="border-default rounded-md border px-2 py-1 text-sm"
            data-testid="wa-sender-number"
            value={numberId}
            disabled={!isAdmin}
            onChange={(e) => setNumberId(e.target.value)}>
            {sender.numbers.map((n) => (
              <option key={n.id} value={n.id}>
                {n.display || n.id}
              </option>
            ))}
          </select>
        )}
        {sender.numbers.length === 0 && (
          <p className="text-subtle text-sm">No Whatsaff number is active on your account yet.</p>
        )}
        {sender.mode === "own" && sender.displayNumber && (
          <p className="text-subtle text-sm" dir="ltr">
            Current: {sender.displayNumber} {sender.verified ? "(verified)" : "(not verified, using the shared number)"}
          </p>
        )}
        {!isAdmin && <p className="text-subtle text-sm">Only an owner or admin can change the sender.</p>}
        {isAdmin && (
          <Button data-testid="wa-sender-save" loading={busy} onClick={save} disabled={mode === "own" && !numberId}>
            Save sender
          </Button>
        )}
      </div>
    </section>
  );
}

function EventCard({ row }: { row: EventRow }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [s, setS] = useState<WaEventSettings>(row.settings);
  const [windowsText, setWindowsText] = useState(row.settings.reminderWindows.join(", "));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const windows = windowsText
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .map(Number);
    setBusy(true);
    const r = await saveEventWhatsappSettingsAction(row.id, { ...s, reminderWindows: windows });
    setBusy(false);
    if (r.ok) {
      showToast("Saved", "success");
      start(() => router.refresh());
    } else showToast(r.error, "error");
  };

  return (
    <section className="border-subtle rounded-xl border p-4 sm:p-6" data-testid={`wa-event-${row.id}`}>
      <h2 className="text-emphasis text-base font-semibold">{row.title}</h2>
      <p className="text-subtle mb-3 text-sm" dir="ltr">
        /{row.slug}
      </p>
      <div className="stack-y-3 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            data-testid="wa-enabled"
            checked={s.enabled}
            onChange={(e) => setS({ ...s, enabled: e.target.checked })}
          />
          WhatsApp reminders on
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            data-testid="wa-confirmation"
            checked={s.confirmation}
            onChange={(e) => setS({ ...s, confirmation: e.target.checked })}
          />
          Ask the guest to confirm
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            data-testid="wa-phone-required"
            checked={s.phoneRequired}
            onChange={(e) => setS({ ...s, phoneRequired: e.target.checked })}
          />
          Phone number required when booking
        </label>
        <label className="block">
          <span className="text-default">Reminder windows, minutes before the start (comma separated)</span>
          <input
            className="border-default mt-1 block w-full max-w-sm rounded-md border px-2 py-1"
            data-testid="wa-windows"
            dir="ltr"
            value={windowsText}
            onChange={(e) => setWindowsText(e.target.value)}
            placeholder="1440, 60"
          />
          <span className="text-subtle">
            {s.reminderWindows.length > 0 ? `Now: ${s.reminderWindows.map(toHours).join(", ")} before` : "None"}
          </span>
        </label>
        <Button data-testid="wa-save" loading={busy} onClick={save}>
          Save
        </Button>
      </div>
    </section>
  );
}

export function WorkflowsClient(props: { isAdmin: boolean; sender: Sender; eventTypes: EventRow[] }) {
  return (
    <div className="stack-y-6" data-testid="wa-reminders">
      <SenderCard sender={props.sender} isAdmin={props.isAdmin} />
      {props.eventTypes.length === 0 ? (
        <p className="text-subtle text-sm">No event types yet.</p>
      ) : (
        props.eventTypes.map((e) => <EventCard key={`${e.id}-${JSON.stringify(e.settings)}`} row={e} />)
      )}
    </div>
  );
}
