import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/features/tw-onboarding/seed", () => ({ bookYourselfUrl: () => null }));
vi.mock("@calcom/lib/constants", () => ({ APP_NAME: "Timeway", WEBAPP_URL: "https://timeway.co" }));
vi.mock("@calcom/lib/hooks/useLocale", () => ({ useLocale: () => ({ t: (k: string) => k }) }));
vi.mock("@calcom/trpc/react/hooks/useMeQuery", () => ({ default: () => ({ data: null }) }));
vi.mock("@calcom/ui/components/button", () => ({ Button: () => null }));
vi.mock("@calcom/ui/components/dialog", () => ({ Dialog: () => null, DialogContent: () => null }));
vi.mock("@calcom/ui/components/logo", () => ({ Logo: () => null }));
vi.mock("@coss/ui/icons", () => ({ CheckIcon: () => null, UserIcon: () => null }));
vi.mock("../hooks/useWelcomeToTimewayModal", () => ({ useWelcomeToTimewayModal: () => ({}) }));

import { WELCOME_FEATURES } from "./WelcomeToTimewayModal";
import en from "../../../../../packages/i18n/locales/en/common.json";

describe("welcome modal feature list", () => {
  it("lists Timeway Video (Camv) and not the phone agent", () => {
    expect(WELCOME_FEATURES).toContain("timeway_video");
    expect(WELCOME_FEATURES).not.toContain("timeway_phone_agent");
    expect((en as Record<string, string>).timeway_video).toBe("Timeway Video");
  });
});
