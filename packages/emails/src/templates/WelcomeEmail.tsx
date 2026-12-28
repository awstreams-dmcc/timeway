import { WEBAPP_URL, WEBSITE_URL } from "@calcom/lib/constants";

import { emailDir } from "../../lib/htmlLangDir";
import {
  formatWelcomePrice,
  WELCOME_COPY,
  type WelcomePlan,
  type WelcomeProPrice,
  welcomeLocale,
} from "../../lib/welcome-copy";
import { BaseEmailHtml, CallToAction } from "../components";

export type WelcomeEmailProps = {
  user: { name?: string | null; email: string };
  locale?: string | null;
  proPrice: WelcomeProPrice;
  proPlan: WelcomePlan;
  /** Overridable for tests; default to the app's real routes. */
  links?: { bookingLink?: string; calendar?: string; reminders?: string; upgrade?: string; camv?: string };
};

export const welcomeLinks = (links: WelcomeEmailProps["links"] = {}) => ({
  bookingLink: links.bookingLink ?? `${WEBAPP_URL}/event-types`,
  calendar: links.calendar ?? `${WEBAPP_URL}/apps/installed/calendar`,
  reminders: links.reminders ?? `${WEBAPP_URL}/workflows`,
  upgrade: links.upgrade ?? `${WEBAPP_URL}/upgrade`,
  camv: links.camv ?? "https://camv.co",
});

export const WelcomeEmail = (props: WelcomeEmailProps) => {
  const loc = welcomeLocale(props.locale);
  const dir = emailDir(loc);
  const c = WELCOME_COPY[loc];
  const l = welcomeLinks(props.links);
  const align = dir === "rtl" ? "right" : "left";
  const name = props.user.name?.trim() || props.user.email.split("@")[0];
  const trial = props.proPrice.trialDays && props.proPrice.trialDays > 0 ? props.proPrice.trialDays : 0;
  const stepHrefs = [l.bookingLink, l.calendar, l.reminders];
  const h2 = { fontWeight: 600, fontSize: "20px", lineHeight: "28px", margin: "24px 0 8px" } as const;
  const p = { fontWeight: 400, fontSize: "16px", lineHeight: "24px", margin: "0 0 8px" } as const;

  return (
    <BaseEmailHtml subject={c.subject}>
      <div dir={dir} lang={loc} style={{ textAlign: align, direction: dir }}>
        <span style={{ display: "none", maxHeight: 0, overflow: "hidden", opacity: 0 }}>{c.preheader}</span>
        <p style={{ fontWeight: 600, fontSize: "28px", lineHeight: "34px", margin: "8px 0 12px" }}>
          {c.greeting(name)}
        </p>
        <p style={p}>{c.intro}</p>

        <p style={h2}>{c.benefitsTitle}</p>
        {c.benefits.map((b) => (
          <div key={b.title} style={{ margin: "0 0 12px" }}>
            <p style={{ ...p, fontWeight: 600, margin: 0 }}>{b.title}</p>
            <p style={{ ...p, color: "#4B5563" }}>{b.body}</p>
          </div>
        ))}

        <p style={h2}>{c.stepsTitle}</p>
        {c.steps.map((s, i) => (
          <div key={s.label} style={{ margin: "0 0 14px" }}>
            <p style={{ ...p, margin: "0 0 6px" }}>{s.label}</p>
            <CallToAction label={s.button} href={stepHrefs[i]} />
          </div>
        ))}

        <div
          style={{
            margin: "24px 0 8px",
            padding: "16px",
            border: "1px solid #E5E7EB",
            borderRadius: "8px",
            backgroundColor: "#F9FAFB",
          }}>
          <p style={{ ...h2, margin: "0 0 8px" }}>{c.upgradeTitle}</p>
          <p style={p}>{c.upgradeIntro(formatWelcomePrice(props.proPrice))}</p>
          <ul style={{ ...p, margin: "0 0 8px", padding: dir === "rtl" ? "0 20px 0 0" : "0 0 0 20px" }}>
            {c.upgradeBullets(props.proPlan).map((b) => (
              <li key={b} style={{ margin: "0 0 6px" }}>
                {b}
              </li>
            ))}
          </ul>
          {trial ? <p style={{ ...p, fontWeight: 600 }}>{c.trialLine(trial)}</p> : null}
          <CallToAction label={c.upgradeButton} href={l.upgrade} />
        </div>

        <p style={{ ...p, margin: "24px 0 0" }}>
          {c.signOff}
          <br />
          <a href={WEBSITE_URL} style={{ color: "#3E3E3E" }} target="_blank" rel="noreferrer">
            {c.team}
          </a>
        </p>
      </div>
    </BaseEmailHtml>
  );
};
