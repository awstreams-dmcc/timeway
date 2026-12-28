// TW-WELCOME-EMAIL (t_b3573cf4): all welcome-email copy in one place so the Arabic can be reviewed as one block.
// No price is typed here: the caller passes the Pro price read from the PART CM price table.
export type WelcomeLocale = "en" | "ar";

/** Pro entitlements the bullets state; the caller reads them from the plan tables (WA_ALLOWANCE, SEATS_INCLUDED). */
export type WelcomePlan = { waAllowance: number; seats: number };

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
  upgradeIntro: (price: string) => string;
  upgradeBullets: (plan: WelcomePlan) => string[];
  /** Rendered only when a trial exists (trialDays > 0). */
  trialLine: (trialDays: number) => string;
  upgradeButton: string;
  signOff: string;
  team: string;
  perMonth: string;
};

export const WELCOME_COPY: Record<WelcomeLocale, WelcomeCopy> = {
  en: {
    subject: "🎉 Welcome to Timeway: your bookings now book themselves",
    preheader: "Your account is ready. Two minutes from your first booking.",
    greeting: (name) => `Welcome, ${name}, we're glad you're here!`,
    intro:
      "Your email is verified, and you now have what the best consultants, clinics and sales teams use: one link that turns \"when can we meet?\" into a confirmed appointment, with no back-and-forth and no forgotten meetings.",
    benefitsTitle: "What changes from today",
    benefits: [
      {
        title: "✨ Your own link",
        body: "Put it in your email signature, on WhatsApp or Instagram, and let clients pick a time from your free slots only.",
      },
      {
        title: "📅 Your calendar works for you",
        body: "We read your busy times from Google Calendar and write every new booking back automatically. No clashes, no double bookings.",
      },
      {
        title: "💬 WhatsApp reminds them for you",
        body: "An instant confirmation and a reminder before the appointment reach your client on WhatsApp, so they show up on time.",
      },
      {
        title: "🎥 A video room, ready",
        body: "Every booking comes with a direct Camv link. No apps, no passwords.",
      },
      {
        title: "🌍 Arabic and English",
        body: "Your booking page speaks your client's language, with the right text direction and Hijri dates when needed.",
      },
    ],
    stepsTitle: "Start in two minutes",
    steps: [
      { label: "1. Create your first booking link", button: "Create my link now" },
      { label: "2. Connect Google Calendar", button: "Connect my calendar" },
      { label: "3. Turn on WhatsApp reminders", button: "Turn on reminders" },
    ],
    upgradeTitle: "Why professionals choose Pro",
    upgradeIntro: (price) =>
      `Because every missed appointment costs more than the subscription. With Pro at ${price} a month (tax included) you get:`,
    upgradeBullets: (plan) => [
      `${plan.waAllowance} WhatsApp messages a month for your clients' confirmations and reminders`,
      "Paid bookings: take payment up front through Stripe and get paid before the appointment",
      `${plan.seats} seats for your team on the same account`,
    ],
    trialLine: (days) => `Try Pro free for ${days} days. Cancel any time.`,
    upgradeButton: "Try Pro now",
    signOff: "Happy scheduling,",
    team: "The Timeway team",
    perMonth: "month",
  },
  ar: {
    subject: "🎉 أهلًا بك في Timeway — مواعيدك من اليوم تُحجز وحدها",
    preheader: "حسابك جاهز. دقيقتان وتستقبل أول حجز.",
    greeting: (name) => `أهلًا ${name}، سعداء بوجودك معنا!`,
    intro:
      "تم تأكيد بريدك، وأصبح لديك الآن ما يملكه أفضل المستشارين والعيادات وفرق المبيعات: رابط واحد يحوّل \"متى نتقابل؟\" إلى موعد مؤكد — بلا رسائل ذهاب وإياب، وبلا مواعيد منسية.",
    benefitsTitle: "ماذا يتغيّر من اليوم؟",
    benefits: [
      {
        title: "✨ رابطك الخاص",
        body: "شاركه في توقيع بريدك أو على واتساب أو إنستغرام، ودع عملاءك يختارون الوقت الذي يناسبهم من أوقاتك المتاحة فقط.",
      },
      {
        title: "📅 تقويمك يعمل عنك",
        body: "نقرأ انشغالك من Google Calendar ونكتب كل حجز جديد فيه تلقائيًا. لا تعارض، لا حجز مزدوج.",
      },
      {
        title: "💬 واتساب يذكّر بدلًا منك",
        body: "تأكيد فوري وتذكير قبل الموعد يصلان إلى عميلك على واتساب، فيحضر في وقته.",
      },
      { title: "🎥 غرفة فيديو جاهزة", body: "كل حجز يأتي برابط Camv مباشر. لا تطبيقات، لا كلمات مرور." },
      {
        title: "🌍 بالعربية والإنجليزية",
        body: "صفحة حجزك تتحدث لغة عميلك، باتجاه صحيح وتقويم هجري عند الحاجة.",
      },
    ],
    stepsTitle: "ابدأ في دقيقتين",
    steps: [
      { label: "١. أنشئ رابط الحجز الأول", button: "أنشئ رابطي الآن" },
      { label: "٢. اربط تقويم Google", button: "اربط تقويمي" },
      { label: "٣. فعّل تذكيرات واتساب", button: "فعّل التذكيرات" },
    ],
    upgradeTitle: "لماذا يختار المحترفون Pro؟",
    upgradeIntro: (price) =>
      `لأن كل موعد ضائع يكلّف أكثر من الاشتراك. مع Pro بـ ${price} شهريًا (شامل الضريبة) تحصل على:`,
    upgradeBullets: (plan) => [
      `رصيد ${plan.waAllowance} رسالة واتساب شهريًا لتأكيدات وتذكيرات عملائك`,
      "حجوزات مدفوعة: اطلب الدفع مقدّمًا عبر Stripe واستلم أموالك قبل الموعد",
      `${plan.seats} مقاعد لفريقك على نفس الحساب`,
    ],
    trialLine: (days) => `جرّب Pro مجانًا ${days} يومًا وألغِ متى شئت.`,
    upgradeButton: "جرّب Pro الآن",
    signOff: "مواعيد موفقة،",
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
