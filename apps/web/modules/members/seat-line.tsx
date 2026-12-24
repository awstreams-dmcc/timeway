import type { SeatUsage } from "@calcom/features/tw-members/seats";

type SeatInput = Pick<SeatUsage, "allowance" | "accepted" | "extraSeats" | "extraSeatCents">;

type T = (key: string, options?: Record<string, unknown>) => string;

const usd = (cents: number) => `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;

/**
 * TW-J9 seat line: "<included> included, <used> used, <extra> extra x $8". Shared by /members and
 * /settings/billing. Numbers and price come from computeSeatUsage (PART CM, tax inclusive); the
 * Latin price/number run is isolated with <bdi> so it reads correctly inside Arabic (RTL) text.
 */
export function seatLineText(seats: SeatInput, t: T): string {
  const plain = { interpolation: { escapeValue: false } };
  if (seats.extraSeatCents === null)
    return t("tw_seat_line_flat", { included: seats.allowance, used: seats.accepted, ...plain });
  return t("tw_seat_line", {
    included: seats.allowance,
    used: seats.accepted,
    extra: seats.extraSeats,
    price: usd(seats.extraSeatCents),
    ...plain,
  });
}

export function SeatLine({ seats, t }: { seats: SeatInput; t: T }) {
  return (
    <p className="text-emphasis text-sm" data-testid="seat-line">
      <bdi>{seatLineText(seats, t)}</bdi>
    </p>
  );
}
