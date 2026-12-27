export type EmailLocale = "en" | "ar";

/** Only locales we have a translated email for; anything else falls back to English. */
export function resolveEmailLocale(...candidates: Array<string | null | undefined>): EmailLocale {
  for (const c of candidates) {
    const primary = (c ?? "").trim().replace(/_/g, "-").split("-")[0].toLowerCase();
    if (primary === "ar") return "ar";
    if (primary === "en") return "en";
  }
  return "en";
}

export type OrgRoleKey = "owner" | "admin" | "member";

type InviteStrings = {
  subject: (p: { inviter: string; org: string }) => string;
  preheader: (p: { inviter: string; org: string }) => string;
  heading: (p: { org: string }) => string;
  intro: (p: { inviter: string; org: string; role: string }) => string;
  roleLabel: string;
  roles: Record<OrgRoleKey, string>;
  canLabel: string;
  can: Record<OrgRoleKey, string[]>;
  expires: (p: { date: string; days: number }) => string;
  button: string;
  fallback: string;
  ignore: string;
  help: string;
  terms: string;
  privacy: string;
  tagline: string;
};

export const INVITE_STRINGS: Record<EmailLocale, InviteStrings> = {
  en: {
    subject: ({ inviter, org }) => `${inviter} invited you to join ${org} on Timeway`,
    preheader: ({ inviter, org }) => `${inviter} invited you to ${org}. Accept within 7 days.`,
    heading: ({ org }) => `Join ${org} on Timeway`,
    intro: ({ inviter, org, role }) => `${inviter} has invited you to join ${org} on Timeway as ${role}.`,
    roleLabel: "Your role",
    roles: { owner: "Owner", admin: "Admin", member: "Member" },
    canLabel: "What you can do",
    can: {
      owner: [
        "Manage members, roles and billing for the organization",
        "Create and manage teams, booking pages and workflows",
        "Share your availability and take bookings",
      ],
      admin: [
        "Invite and manage members and teams",
        "Create and manage booking pages and workflows",
        "Share your availability and take bookings",
      ],
      member: [
        "Create your own booking pages",
        "Share your availability and take bookings",
        "Join the organization's teams",
      ],
    },
    expires: ({ date, days }) => `This invitation expires on ${date} (${days} days from now).`,
    button: "Accept invitation",
    fallback: "If the button does not work, copy this link into your browser:",
    ignore:
      "If you were not expecting this invitation, you can ignore this email; nothing happens until you accept.",
    help: "Questions? Write to",
    terms: "Terms",
    privacy: "Privacy",
    tagline: "Find a time that works.",
  },
  ar: {
    subject: ({ inviter, org }) => `دعوة من ${inviter} للانضمام إلى ${org} على Timeway`,
    preheader: ({ inviter, org }) => `دعوة من ${inviter} للانضمام إلى ${org}. اقبلها خلال 7 أيام.`,
    heading: ({ org }) => `انضم إلى ${org} على Timeway`,
    intro: ({ inviter, org, role }) =>
      `وصلتك دعوة من ${inviter} للانضمام إلى ${org} على Timeway بصفة ${role}.`,
    roleLabel: "دورك",
    roles: { owner: "مالك", admin: "مشرف", member: "عضو" },
    canLabel: "ما يمكنك فعله",
    can: {
      owner: [
        "إدارة الأعضاء والأدوار والفوترة للمؤسسة",
        "إنشاء وإدارة الفرق وصفحات الحجز وسير العمل",
        "مشاركة أوقات توفرك واستقبال الحجوزات",
      ],
      admin: [
        "دعوة الأعضاء والفرق وإدارتهم",
        "إنشاء وإدارة صفحات الحجز وسير العمل",
        "مشاركة أوقات توفرك واستقبال الحجوزات",
      ],
      member: [
        "إنشاء صفحات الحجز الخاصة بك",
        "مشاركة أوقات توفرك واستقبال الحجوزات",
        "الانضمام إلى فرق المؤسسة",
      ],
    },
    expires: ({ date, days }) => `تنتهي صلاحية هذه الدعوة في ${date} (بعد ${days} أيام).`,
    button: "قبول الدعوة",
    fallback: "إذا لم يعمل الزر، انسخ هذا الرابط إلى المتصفح:",
    ignore: "إذا لم تكن تتوقع هذه الدعوة، يمكنك تجاهل هذه الرسالة؛ لن يحدث شيء حتى تقبلها.",
    help: "أسئلة؟ راسلنا على",
    terms: "الشروط",
    privacy: "الخصوصية",
    tagline: "ابحث عن وقت يناسبك.",
  },
};

type PaymentStrings = {
  subject: (p: { title: string }) => string;
  preheader: (p: { title: string; amount: string }) => string;
  heading: string;
  intro: (p: { title: string }) => string;
  amountLabel: string;
  eventLabel: string;
  whenLabel: string;
  zoneLabel: string;
  hostLabel: string;
  referenceLabel: string;
  button: string;
  fallback: string;
  help: string;
  terms: string;
  privacy: string;
  tagline: string;
};

/** "Payment received" receipt copy (TW-EMAIL). */
export const PAYMENT_STRINGS: Record<EmailLocale, PaymentStrings> = {
  en: {
    subject: ({ title }) => `Receipt for your payment: ${title}`,
    preheader: ({ title, amount }) => `We received your payment of ${amount} for ${title}.`,
    heading: "Payment received",
    intro: ({ title }) => `Thank you. We received your payment for ${title}.`,
    amountLabel: "Amount paid",
    eventLabel: "Event",
    whenLabel: "When",
    zoneLabel: "Time zone",
    hostLabel: "Host",
    referenceLabel: "Reference",
    button: "View booking",
    fallback: "If the button does not work, copy this link into your browser:",
    help: "Questions? Write to",
    terms: "Terms",
    privacy: "Privacy",
    tagline: "Find a time that works.",
  },
  ar: {
    subject: ({ title }) => `إيصال دفعتك: ${title}`,
    preheader: ({ title, amount }) => `استلمنا دفعتك بمبلغ ${amount} مقابل ${title}.`,
    heading: "تم استلام الدفعة",
    intro: ({ title }) => `شكرًا لك. استلمنا دفعتك مقابل ${title}.`,
    amountLabel: "المبلغ المدفوع",
    eventLabel: "الفعالية",
    whenLabel: "الموعد",
    zoneLabel: "المنطقة الزمنية",
    hostLabel: "المضيف",
    referenceLabel: "المرجع",
    button: "عرض الحجز",
    fallback: "إذا لم يعمل الزر، انسخ هذا الرابط إلى المتصفح:",
    help: "أسئلة؟ راسلنا على",
    terms: "الشروط",
    privacy: "الخصوصية",
    tagline: "ابحث عن وقت يناسبك.",
  },
};
