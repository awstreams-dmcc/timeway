import { EmailMessage } from "cloudflare:email";

const FORWARD_TO = "md@awstreams.com";
const SELF = "help@timeway.co";
const BODY = "Thanks for writing to Timeway. We have received your message and our team will reply by email shortly.\n\nThis is an automatic acknowledgement; there is no need to reply to it.\n\nTimeway Support\n";

function skipReason(msg) {
  const h = msg.headers;
  const from = (msg.from || "").toLowerCase();
  const as = (h.get("auto-submitted") || "no").toLowerCase();
  if (as !== "no") return "auto-submitted";
  const prec = (h.get("precedence") || "").toLowerCase();
  if (["bulk", "junk", "list", "auto_reply"].includes(prec)) return "precedence";
  if (h.get("list-id") || h.get("list-unsubscribe")) return "list";
  if (h.get("x-auto-response-suppress")) return "suppress";
  if (!from || from === "<>" || /^(mailer-daemon|postmaster|noreply|no-reply|donotreply|do-not-reply|bounce)/.test(from.split("@")[0])) return "system-sender";
  if (from === SELF || from.endsWith("@timeway.co") && from.startsWith("help@")) return "self";
  if (from === FORWARD_TO) return "md";
  return null;
}

export default {
  async email(message, env) {
    await message.forward(FORWARD_TO);
    await env.SEEN.put("lastrun", new Date().toISOString(), {expirationTtl: 3600});
    try {
      const why = skipReason(message);
      if (why) return;
      const sender = message.from.toLowerCase();
      const key = "replied:" + sender;
      if (await env.SEEN.get(key)) return;
      await env.SEEN.put(key, "1", { expirationTtl: 86400 });
      const mid = message.headers.get("message-id");
      if (!mid) return;
      const subj = (message.headers.get("subject") || "").replace(/[\r\n]+/g, " ");
      const raw = [
        `From: Timeway Support <${SELF}>`,
        `To: ${message.from}`,
        `Subject: ${/^re:/i.test(subj) ? subj : "Re: " + subj}`,
        `In-Reply-To: ${mid}`,
        `References: ${mid}`,
        `Message-ID: <${crypto.randomUUID()}@timeway.co>`,
        `Date: ${new Date().toUTCString()}`,
        "Auto-Submitted: auto-replied",
        "X-Auto-Response-Suppress: All",
        "Precedence: auto_reply",
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=UTF-8",
        "",
        BODY,
      ].join("\r\n");
      await message.reply(new EmailMessage(SELF, message.from, raw));
    } catch (e) {
      await env.SEEN.put("lasterr", String(e && e.message), {expirationTtl: 86400});
    }
  },
};
