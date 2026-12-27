/**
 * TW-EMAIL: the one branded Timeway email shell (logo, colours, RTL, legal footer).
 * Plain string/table HTML with inline styles so it renders in every mail client.
 * Every dynamic value passes through esc().
 */
import { emailDir, emailLang } from "../htmlLangDir";
import {
  type EmailLocale,
  INVITE_STRINGS,
  type OrgRoleKey,
  PAYMENT_STRINGS,
  resolveEmailLocale,
} from "./emailStrings";

export const BRAND = {
  ink: "#16395E",
  seafoam: "#79BBAE",
  paper: "#F8F8F4",
  text: "#1F2A37",
  muted: "#5B6776",
  font: "'DM Sans','Segoe UI',Helvetica,Arial,sans-serif",
  fontAr: "'Segoe UI',Tahoma,'Noto Sans Arabic',Arial,sans-serif",
} as const;

export const esc = (s: string) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** Only http(s) links reach an href. */
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : "#");

export type BrandShell = {
  locale: EmailLocale;
  title: string;
  preheader: string;
  bodyHtml: string;
  baseUrl: string;
  supportEmail: string;
  termsLabel: string;
  privacyLabel: string;
  helpLabel: string;
  tagline: string;
};

export function renderBrandShell(s: BrandShell): string {
  const dir = emailDir(s.locale);
  const align = dir === "rtl" ? "right" : "left";
  const font = s.locale === "ar" ? BRAND.fontAr : BRAND.font;
  const base = s.baseUrl.replace(/\/$/, "");
  return `<!doctype html>
<html lang="${emailLang(s.locale)}" dir="${dir}" xmlns="http://www.w3.org/1999/xhtml">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(s.title)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.paper};font-family:${font};color:${BRAND.text};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(s.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.paper};"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #E3E6EA;">
<tr><td style="background:${BRAND.ink};height:6px;line-height:6px;font-size:0;border-bottom:3px solid ${BRAND.seafoam};">&nbsp;</td></tr>
<tr><td align="${align}" style="padding:28px 32px 8px 32px;"><img src="${esc(base)}/emails/timeway-logo.png" alt="Timeway" width="150" style="display:block;border:0;height:auto;width:150px;"></td></tr>
<tr><td align="${align}" dir="${dir}" style="padding:8px 32px 32px 32px;text-align:${align};font-family:${font};font-size:16px;line-height:26px;color:${BRAND.text};">${s.bodyHtml}</td></tr>
<tr><td align="${align}" dir="${dir}" style="background:${BRAND.paper};padding:20px 32px;text-align:${align};font-family:${font};font-size:12px;line-height:20px;color:${BRAND.muted};border-top:1px solid #E3E6EA;">
<div style="color:${BRAND.ink};font-weight:600;">Timeway &middot; ${esc(s.tagline)}</div>
<div>${esc(s.helpLabel)} <a href="mailto:${esc(s.supportEmail)}" style="color:${BRAND.ink};">${esc(s.supportEmail)}</a></div>
<div><a href="${esc(base)}/terms" style="color:${BRAND.ink};">${esc(s.termsLabel)}</a> &middot; <a href="${esc(base)}/privacy" style="color:${BRAND.ink};">${esc(s.privacyLabel)}</a></div>
<div>&copy; ${new Date().getUTCFullYear()} Timeway</div>
</td></tr>
</table></td></tr></table>
</body></html>`;
}

export function renderButton(label: string, href: string, locale: EmailLocale): string {
  const font = locale === "ar" ? BRAND.fontAr : BRAND.font;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;"><tr><td bgcolor="${BRAND.ink}" style="border-radius:8px;"><a href="${esc(safeUrl(href))}" style="display:inline-block;padding:14px 28px;font-family:${font};font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;background:${BRAND.ink};">${esc(label)}</a></td></tr></table>`;
}

export type OrgInviteEmailInput = {
  to: string;
  orgName: string;
  inviterName: string;
  role: OrgRoleKey | string;
  joinLink: string;
  expiresAt: Date;
  /** Recipient's saved locale when the address already has an account. */
  recipientLocale?: string | null;
  /** Inviter's locale; used for a brand-new address. */
  inviterLocale?: string | null;
  baseUrl: string;
  supportEmail?: string;
  now?: Date;
};

const asRoleKey = (r: string): OrgRoleKey => (r === "owner" || r === "admin" ? r : "member");

function formatDate(d: Date, locale: EmailLocale): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export function renderOrgInviteEmail(i: OrgInviteEmailInput): {
  subject: string;
  html: string;
  text: string;
  locale: EmailLocale;
} {
  const locale = resolveEmailLocale(i.recipientLocale, i.inviterLocale);
  const t = INVITE_STRINGS[locale];
  const role = asRoleKey(i.role);
  const roleName = t.roles[role];
  const now = i.now ?? new Date();
  const days = Math.max(1, Math.ceil((i.expiresAt.getTime() - now.getTime()) / 86400_000));
  const date = formatDate(i.expiresAt, locale);
  const p = { inviter: i.inviterName, org: i.orgName };
  const support = i.supportEmail ?? "help@timeway.co";
  const font = locale === "ar" ? BRAND.fontAr : BRAND.font;
  const dir = emailDir(locale);
  const pad = dir === "rtl" ? "padding-right:20px;padding-left:0;" : "padding-left:20px;padding-right:0;";

  const bodyHtml = `
<h1 style="margin:8px 0 12px 0;font-family:${font};font-size:24px;line-height:32px;color:${BRAND.ink};">${esc(t.heading(p))}</h1>
<p style="margin:0 0 16px 0;">${esc(t.intro({ ...p, role: roleName }))}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${BRAND.paper};border-radius:8px;border-${dir === "rtl" ? "right" : "left"}:4px solid ${BRAND.seafoam};"><tr><td style="padding:14px 18px;font-size:15px;line-height:24px;text-align:${dir === "rtl" ? "right" : "left"};">
<div style="color:${BRAND.muted};font-size:13px;">${esc(t.roleLabel)}</div>
<div style="font-weight:600;color:${BRAND.ink};margin-bottom:10px;">${esc(roleName)}</div>
<div style="color:${BRAND.muted};font-size:13px;">${esc(t.canLabel)}</div>
<ul style="margin:4px 0 0 0;${pad}">${t.can[role].map((c) => `<li style="margin:2px 0;">${esc(c)}</li>`).join("")}</ul>
</td></tr></table>
${renderButton(t.button, i.joinLink, locale)}
<p style="margin:0 0 16px 0;font-size:14px;color:${BRAND.muted};">${esc(t.expires({ date, days }))}</p>
<p style="margin:0 0 4px 0;font-size:13px;color:${BRAND.muted};">${esc(t.fallback)}</p>
<p style="margin:0 0 20px 0;font-size:13px;word-break:break-all;direction:ltr;text-align:${dir === "rtl" ? "right" : "left"};"><a href="${esc(safeUrl(i.joinLink))}" style="color:${BRAND.ink};">${esc(i.joinLink)}</a></p>
<p style="margin:0;font-size:13px;color:${BRAND.muted};">${esc(t.ignore)}</p>`;

  const html = renderBrandShell({
    locale,
    title: t.subject(p),
    preheader: t.preheader(p),
    bodyHtml,
    baseUrl: i.baseUrl,
    supportEmail: support,
    termsLabel: t.terms,
    privacyLabel: t.privacy,
    helpLabel: t.help,
    tagline: t.tagline,
  });

  const text = [
    t.heading(p),
    "",
    t.intro({ ...p, role: roleName }),
    "",
    `${t.roleLabel}: ${roleName}`,
    `${t.canLabel}:`,
    ...t.can[role].map((c) => `- ${c}`),
    "",
    t.expires({ date, days }),
    "",
    `${t.button}: ${i.joinLink}`,
    "",
    t.ignore,
    "",
    `Timeway - ${t.tagline}`,
    `${t.help} ${support}`,
  ].join("\n");

  return { subject: t.subject(p), html, text, locale };
}

export type PaymentReceiptEmailInput = {
  /** Smallest currency unit (cents/fils). */
  amount: number;
  currency: string;
  eventTitle: string;
  startTime: Date | string;
  endTime: Date | string;
  /** IANA zone of the recipient. */
  timeZone: string;
  hostName: string;
  reference?: string | null;
  bookingUrl: string;
  recipientLocale?: string | null;
  baseUrl: string;
  supportEmail?: string;
};

export function formatReceiptAmount(amount: number, currency: string, locale: EmailLocale): string {
  const tag = locale === "ar" ? "ar-EG-u-nu-latn" : "en";
  try {
    return new Intl.NumberFormat(tag, { style: "currency", currency: currency.toUpperCase() }).format(
      amount / 100
    );
  } catch {
    return `${(amount / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

function formatWhen(start: Date, end: Date, zone: string, locale: EmailLocale) {
  const tag = locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
  const make = (o: Intl.DateTimeFormatOptions, d: Date) => {
    try {
      return new Intl.DateTimeFormat(tag, { ...o, timeZone: zone }).format(d);
    } catch {
      return new Intl.DateTimeFormat(tag, { ...o, timeZone: "UTC" }).format(d);
    }
  };
  const date = make({ weekday: "long", day: "numeric", month: "long", year: "numeric" }, start);
  const hm = { hour: "numeric", minute: "2-digit" } as const;
  return {
    date,
    time: `${make(hm, start)} - ${make(hm, end)}`,
    zone: `${zone} (${make({ timeZoneName: "short" }, start).split(/,?\s/).pop()})`,
  };
}

export function renderPaymentReceiptEmail(i: PaymentReceiptEmailInput): {
  subject: string;
  html: string;
  text: string;
  locale: EmailLocale;
} {
  const locale = resolveEmailLocale(i.recipientLocale);
  const t = PAYMENT_STRINGS[locale];
  const dir = emailDir(locale);
  const side = dir === "rtl" ? "right" : "left";
  const font = locale === "ar" ? BRAND.fontAr : BRAND.font;
  const support = i.supportEmail ?? "help@timeway.co";
  const amount = formatReceiptAmount(i.amount, i.currency, locale);
  const when = formatWhen(new Date(i.startTime), new Date(i.endTime), i.timeZone, locale);
  const p = { title: i.eventTitle };

  const row = (label: string, value: string, ltrValue = false) =>
    `<tr><td style="padding:8px 0;border-top:1px solid #E3E6EA;font-size:15px;line-height:22px;text-align:${side};"><div style="color:${BRAND.muted};font-size:13px;">${esc(label)}</div><div style="font-weight:600;color:${BRAND.ink};${ltrValue ? `direction:ltr;unicode-bidi:embed;text-align:${side};word-break:break-all;` : ""}">${esc(value)}</div></td></tr>`;

  const bodyHtml = `
<h1 style="margin:8px 0 12px 0;font-family:${font};font-size:24px;line-height:32px;color:${BRAND.ink};">${esc(t.heading)}</h1>
<p style="margin:0 0 16px 0;">${esc(t.intro(p))}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${BRAND.paper};border-radius:8px;border-${side}:4px solid ${BRAND.seafoam};margin:0 0 16px 0;"><tr><td style="padding:16px 18px;text-align:${side};">
<div style="color:${BRAND.muted};font-size:13px;">${esc(t.amountLabel)}</div>
<div style="font-size:32px;line-height:40px;font-weight:700;color:${BRAND.ink};direction:ltr;unicode-bidi:embed;text-align:${side};">${esc(amount)}</div>
</td></tr></table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 8px 0;">
${row(t.eventLabel, i.eventTitle)}
${row(t.whenLabel, `${when.date}, ${when.time}`)}
${row(t.zoneLabel, when.zone)}
${row(t.hostLabel, i.hostName)}
${i.reference ? row(t.referenceLabel, i.reference, true) : ""}
</table>
${renderButton(t.button, i.bookingUrl, locale)}
<p style="margin:0 0 4px 0;font-size:13px;color:${BRAND.muted};">${esc(t.fallback)}</p>
<p style="margin:0;font-size:13px;word-break:break-all;direction:ltr;text-align:${side};"><a href="${esc(safeUrl(i.bookingUrl))}" style="color:${BRAND.ink};">${esc(i.bookingUrl)}</a></p>`;

  const html = renderBrandShell({
    locale,
    title: t.subject(p),
    preheader: t.preheader({ ...p, amount }),
    bodyHtml,
    baseUrl: i.baseUrl,
    supportEmail: support,
    termsLabel: t.terms,
    privacyLabel: t.privacy,
    helpLabel: t.help,
    tagline: t.tagline,
  });

  const text = [
    t.heading,
    "",
    t.intro(p),
    "",
    `${t.amountLabel}: ${amount}`,
    `${t.eventLabel}: ${i.eventTitle}`,
    `${t.whenLabel}: ${when.date}, ${when.time}`,
    `${t.zoneLabel}: ${when.zone}`,
    `${t.hostLabel}: ${i.hostName}`,
    ...(i.reference ? [`${t.referenceLabel}: ${i.reference}`] : []),
    "",
    `${t.button}: ${i.bookingUrl}`,
    "",
    `Timeway - ${t.tagline}`,
    `${t.help} ${support}`,
  ].join("\n");

  return { subject: t.subject(p), html, text, locale };
}
