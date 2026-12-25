// TW-WELCOME-EMAIL (t_b3573cf4): all welcome-email copy in one place so the Arabic can be reviewed as one block.
// No price is typed here: the caller passes the Pro price read from the PART CM price table.
export type WelcomeLocale = "en" | "ar";

export type WelcomeCopy = {
  subject: string;
  preheader: string;
  greeting: (name: string) => string;
  intro: string;
  benefitsTitle: string;
  benefits: { title: string; body: string }[];
  stepsTitle: string;
  steps: { label: string; button: string }[];
  upgradeTitle: string;
  upgradeBody: (price: string, trialDays: number | null) => string;
  upgradeButton: string;
  signOff: string;
  team: string;
  perMonth: string;
};

export const WELCOME_COPY: Record<WelcomeLocale, WelcomeCopy> = {
  en: {
    subject: "Welcome to Timeway",
    preheader: "Your email is verified. Here is how to get your first booking.",
    greeting: (name) => `Welcome, ${name}!`,
    intro: "Your email is verified and your Timeway account is ready. Here is what you can do with it.",
    benefitsTitle: "What Timeway does for you",
    benefits: [
      { title: "Share one booking link", body: "Send people a link and let them pick a time that is free for you." },
      { title: "Google Calendar sync", body: "Busy times are read from your calendar and new bookings are written back." },
      {
        title: "WhatsApp confirmations and reminders",
        body: "Clients get a confirmation and a reminder on WhatsApp, so fewer of them forget.",
      },
      { title: "Camv video", body: "Every booking can open a Camv video room with no extra setup." },
    ],
    stepsTitle: "Three first steps",
    steps: [
      { label: "1. Create your booking link", button: "Set up my link" },
      { label: "2. Connect Google Calendar", button: "Connect calendar" },
      { label: "3. Turn on WhatsApp reminders", button: "Set up reminders" },
    ],
    upgradeTitle: "Upgrade to Pro",
    upgradeBody: (price, trialDays) =>
      `Pro is ${price} per user a month, tax included.${trialDays ? ` Start with a ${trialDays}-day trial.` : ""}`,
    upgradeButton: "Upgrade to Pro",
    signOff: "Happy scheduling,",
    team: "The Timeway team",
    perMonth: "month",
  },
  ar: {
    subject: "مرحبًا بك في Timeway",
    preheader: "تم تأكيد بريدك الإلكتروني. إليك كيف تحصل على أول حجز.",
    greeting: (name) => `أهلًا بك يا ${name}!`,
    intro: "تم تأكيد بريدك الإلكتروني وحسابك في Timeway جاهز. إليك ما يمكنك فعله به.",
    benefitsTitle: "ماذا يقدّم لك Timeway",
    benefits: [
      { title: "رابط حجز واحد", body: "أرسل رابطًا للناس ودعهم يختارون وقتًا متاحًا عندك." },
      { title: "مزامنة تقويم Google", body: "نقرأ أوقات انشغالك من تقويمك ونكتب الحجوزات الجديدة فيه." },
      {
        title: "تأكيدات وتذكيرات عبر واتساب",
        body: "يصل عملاءك تأكيد وتذكير على واتساب، فيقلّ نسيان المواعيد.",
      },
      { title: "فيديو Camv", body: "يمكن لكل حجز أن يفتح غرفة فيديو Camv دون أي إعداد إضافي." },
    ],
    stepsTitle: "ثلاث خطوات أولى",
    steps: [
      { label: "١. أنشئ رابط الحجز", button: "إعداد رابطي" },
      { label: "٢. اربط تقويم Google", button: "ربط التقويم" },
      { label: "٣. فعّل تذكيرات واتساب", button: "إعداد التذكيرات" },
    ],
    upgradeTitle: "الترقية إلى Pro",
    upgradeBody: (price, trialDays) =>
      `باقة Pro بسعر ${price} للمستخدم شهريًا شاملةً الضريبة.${trialDays ? ` ابدأ بتجربة مجانية لمدة ${trialDays} يومًا.` : ""}`,
    upgradeButton: "الترقية إلى Pro",
    signOff: "جدولة سعيدة،",
    team: "فريق Timeway",
    perMonth: "شهر",
  },
};

export function welcomeLocale(locale?: string | null): WelcomeLocale {
  return (locale ?? "").trim().toLowerCase().startsWith("ar") ? "ar" : "en";
}

export type WelcomeProPrice = { amountMinor: number; currency: string; interval: string; trialDays?: number | null };

/** "$29" for USD; other currencies print as "29 SAR". Amount comes from the caller (PART CM table). */
export function formatWelcomePrice(p: WelcomeProPrice): string {
  const major = p.amountMinor % 100 === 0 ? String(p.amountMinor / 100) : (p.amountMinor / 100).toFixed(2);
  return p.currency === "USD" ? `$${major}` : `${major} ${p.currency}`;
}
