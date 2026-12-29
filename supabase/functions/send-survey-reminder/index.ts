import { createClient } from "jsr:@supabase/supabase-js@2";

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const APP_URL = "https://repasensemble.expo.app";
const SUBJECT = "Petit rappel : le sondage des repas se clôture jeudi 14 h";
const SENDER_EMAIL = Deno.env.get("EMAIL_FROM") ?? "ensemblezolver@gmail.com";
const SENDER_NAME = "Repas Ensemble";

type FamilyMember = {
  id: string;
  family_id: string;
  auth_user_id: string | null;
  name: string;
  role: string;
};

type MealResponse = {
  family_id: string;
  member_id: string;
  day_index: number;
  meal_id: string;
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getParisWeekStart(now: Date): { isReminderTime: boolean; weekStart: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const isReminderTime = values.weekday === "Wed" && values.hour === "20";

  const year = Number(values.year);
  const month = Number(values.month);
  const day = Number(values.day);
  const parisDate = new Date(Date.UTC(year, month - 1, day));
  const mondayOffset = (parisDate.getUTCDay() + 6) % 7;
  parisDate.setUTCDate(parisDate.getUTCDate() - mondayOffset);

  return {
    isReminderTime,
    weekStart: parisDate.toISOString().slice(0, 10),
  };
}

async function sendBrevoEmail(
  recipient: string,
  firstName: string | null,
  missingCount: number,
): Promise<boolean> {
  const apiKey = Deno.env.get("BREVO_API_KEY");
  if (!apiKey) {
    throw new Error("BREVO_CONFIGURATION_MISSING");
  }

  const greeting = firstName ? `Salut ${firstName},` : "Salut,";
  const missingText = missingCount === 1
    ? "Il te reste 1 repas sans réponse pour le sondage de cette semaine."
    : "Il te reste " + missingCount + " repas sans réponse pour le sondage de cette semaine.";
  const htmlGreeting = escapeHtml(greeting);
  const htmlMissingText = escapeHtml(missingText);

  const textPart = [
    greeting,
    "",
    missingText,
    "Tu peux compléter tes réponses avant la clôture du sondage.",
    "",
    `Accéder à Repas Ensemble : ${APP_URL}`,
    "",
    "À bientôt,",
    "Repas Ensemble",
  ].join("\n");

  const htmlPart = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#222">
    <p>${htmlGreeting}</p>
    <p>${htmlMissingText}</p>
    <p>Tu peux compléter tes réponses avant la clôture du sondage.</p>
    <p><a href="${APP_URL}">Accéder à Repas Ensemble</a></p>
    <p>À bientôt,<br>Repas Ensemble</p>
  </div>`;

  const response = await fetch(BREVO_URL, {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender: { email: SENDER_EMAIL, name: SENDER_NAME },
      to: [{ email: recipient }],
      subject: SUBJECT,
      textContent: textPart,
      htmlContent: htmlPart,
    }) });

  if (!response.ok) {
    // Do not return or log provider response content: it may contain recipient data.
    return false;
  }
  return true;
}

async function fetchAllRows<T>(
  queryFactory: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await queryFactory(from, from + pageSize - 1);
    if (error) throw new Error("DATABASE_QUERY_FAILED");
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  return rows;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const expectedSecret = Deno.env.get("SURVEY_REMINDER_CRON_SECRET");
  if (!expectedSecret) {
    return jsonResponse({ error: "FUNCTION_SECRET_NOT_CONFIGURED" }, 503);
  }

  if (req.headers.get("Authorization") !== `Bearer ${expectedSecret}`) {
    return jsonResponse({ error: "UNAUTHORIZED" }, 401);
  }

  let payload: { testEmail?: unknown } = {};
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "INVALID_JSON" }, 400);
  }

  const hasTestEmail = Object.prototype.hasOwnProperty.call(payload, "testEmail");

  // Test mode exits before creating a Supabase client or querying any application data.
  if (hasTestEmail) {
    if (typeof payload.testEmail !== "string" || !payload.testEmail.trim()) {
      return jsonResponse({ error: "INVALID_TEST_EMAIL" }, 400);
    }
    const testEmail = payload.testEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) {
      return jsonResponse({ error: "INVALID_TEST_EMAIL" }, 400);
    }
    try {
      const sent = await sendBrevoEmail(testEmail, "Alex", 5);
      return sent
        ? jsonResponse({ mode: "test", sent: 1 })
        : jsonResponse({ error: "MAIL_PROVIDER_REJECTED_TEST" }, 502);
    } catch (error) {
      const message = error instanceof Error ? error.message : "TEST_SEND_FAILED";
      return jsonResponse({ error: message === "BREVO_CONFIGURATION_MISSING" ? message : "TEST_SEND_FAILED" }, 500);
    }
  }

  const { isReminderTime, weekStart } = getParisWeekStart(new Date());
  if (!isReminderTime) {
    return jsonResponse({ skipped: true, reason: "NOT_WEDNESDAY_20_PARIS_TIME" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "SUPABASE_CONFIGURATION_MISSING" }, 503);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const members = await fetchAllRows<FamilyMember>((from, to) =>
      supabase
        .from("family_members")
        .select("id,family_id,auth_user_id,name,role")
        .range(from, to)
    );

    const responses = await fetchAllRows<MealResponse>((from, to) =>
      supabase
        .from("meal_responses")
        .select("family_id,member_id,day_index,meal_id")
        .eq("week_start", weekStart)
        .gte("day_index", 0)
        .lte("day_index", 6)
        .in("meal_id", ["lunch", "dinner"])
        .range(from, to)
    );

    const slotsByMember = new Map<string, Set<string>>();
    for (const response of responses) {
      const key = `${String(response.family_id)}:${String(response.member_id)}`;
      const slots = slotsByMember.get(key) ?? new Set<string>();
      slots.add(`${response.day_index}:${response.meal_id}`);
      slotsByMember.set(key, slots);
    }

    let attempted = 0;
    let sent = 0;
    let failed = 0;
    let skippedWithoutEmail = 0;

    for (const member of members) {
      if (!member.auth_user_id) {
        skippedWithoutEmail++;
        continue;
      }

      const key = `${String(member.family_id)}:${String(member.id)}`;
      const completedSlots = Math.min(14, slotsByMember.get(key)?.size ?? 0);
      const missingCount = 14 - completedSlots;
      if (missingCount <= 0) continue;

      const { data, error } = await supabase.auth.admin.getUserById(member.auth_user_id);
      if (error || !data.user?.email) {
        skippedWithoutEmail++;
        continue;
      }

      const cleanedName = (member.name ?? "").trim();
      const firstName = cleanedName ? cleanedName.split(/\s+/)[0] : null;

      attempted++;
      try {
        if (await sendBrevoEmail(data.user.email, firstName, missingCount)) {
          sent++;
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }

    return jsonResponse({
      mode: "scheduled",
      weekStart,
      membersChecked: members.length,
      emailsAttempted: attempted,
      emailsSent: sent,
      emailsFailed: failed,
      skippedWithoutEmail,
    });
  } catch {
    return jsonResponse({ error: "REMINDER_PROCESS_FAILED" }, 500);
  }
});
