import { EMAIL_FROM_NAME } from "@calcom/lib/constants";

import { formatWelcomePrice, WELCOME_COPY, welcomeLocale } from "../lib/welcome-copy";
import renderEmail from "../src/renderEmail";
import type { WelcomeEmailProps } from "../src/templates/WelcomeEmail";
import { welcomeLinks } from "../src/templates/WelcomeEmail";
import BaseEmail from "./_base-email";

export default class WelcomeEmail extends BaseEmail {
  input: WelcomeEmailProps;

  constructor(input: WelcomeEmailProps) {
    super();
    this.name = "SEND_WELCOME_EMAIL";
    this.input = input;
  }

  protected async getNodeMailerPayload(): Promise<Record<string, unknown>> {
    const loc = welcomeLocale(this.input.locale);
    const c = WELCOME_COPY[loc];
    const to = this.input.user.name ? `${this.input.user.name} <${this.input.user.email}>` : this.input.user.email;
    return {
      to,
      from: `${EMAIL_FROM_NAME} <${this.getMailerOptions().from}>`,
      subject: c.subject,
      html: await renderEmail("WelcomeEmail", this.input, { locale: loc }),
      text: this.getTextBody(),
    };
  }

  protected getTextBody(): string {
    const loc = welcomeLocale(this.input.locale);
    const c = WELCOME_COPY[loc];
    const l = welcomeLinks(this.input.links);
    const name = this.input.user.name?.trim() || this.input.user.email.split("@")[0];
    const hrefs = [l.bookingLink, l.calendar, l.reminders];
    return [
      c.greeting(name),
      c.intro,
      "",
      c.benefitsTitle,
      ...c.benefits.map((b) => `- ${b.title}: ${b.body}`),
      "",
      c.stepsTitle,
      ...c.steps.map((s, i) => `${s.label}: ${hrefs[i]}`),
      "",
      c.upgradeTitle,
      c.upgradeIntro(formatWelcomePrice(this.input.proPrice)),
      ...c.upgradeBullets(this.input.proPlan).map((b) => `- ${b}`),
      ...(this.input.proPrice.trialDays ? [c.trialLine(this.input.proPrice.trialDays)] : []),
      l.upgrade,
      "",
      c.signOff,
      c.team,
    ].join("\n");
  }
}
