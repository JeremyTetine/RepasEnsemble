import { createClient } from "jsr:@supabase/supabase-js@2";

const APP_URL = "https://repasensemble.expo.app";
const TITLE = "Repas Ensemble";
const SUNDAY_TEXT = "La semaine prochaine se prépare : pense à dire quand tu es là 🍽️";
const THURSDAY_TEXT = "Le sondage ferme à 14 h : il te reste des repas à remplir 🍽️";

type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
type Member = { id: string; family_id: string; auth_user_id: string | null };
type RowResult<T> = { data: T[] | null; error: unknown };

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
function fail(code: string, stage: string, status = 500) {
  console.error(JSON.stringify({ error_code: code, stage }));
  return json({ error_code: code, stage }, status);
}
function safePushCause(status: number) {
  if (status === 400) return "PUSH_REQUEST_INVALID";
  if (status === 401 || status === 403) return "VAPID_AUTH_REJECTED";
  if (status === 404 || status === 410) return "SUBSCRIPTION_EXPIRED";
  if (status === 413) return "PUSH_PAYLOAD_TOO_LARGE";
  if (status === 429) return "PUSH_RATE_LIMITED";
  if (status >= 500 && status <= 599) return "PUSH_SERVICE_UNAVAILABLE";
  if (status >= 200 && status <= 299) return "PUSH_UNEXPECTED_RESPONSE";
  return "PUSH_TRANSPORT_OR_UNKNOWN";
}
function paris(now: Date) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now).map((part) => [part.type, part.value]));
}
function monday(y: number, m: number, d: number) {
  const x = new Date(Date.UTC(y, m - 1, d));
  x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7);
  return x.toISOString().slice(0, 10);
}
function nextMonday(week: string) {
  const x = new Date(week + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + 7);
  return x.toISOString().slice(0, 10);
}
function base64UrlBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}
function base64Url(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function vapidJwkPair(publicKey: string, privateKey: string) {
  const pub = base64UrlBytes(publicKey);
  const priv = base64UrlBytes(privateKey);
  if (pub.length !== 65 || pub[0] !== 4 || priv.length !== 32) throw new Error("VAPID_KEY_FORMAT");
  const x = base64Url(pub.slice(1, 33));
  const y = base64Url(pub.slice(33, 65));
  const d = base64Url(priv);
  return {
    publicKey: { kty: "EC", crv: "P-256", x, y, ext: true, key_ops: ["verify"] },
    privateKey: { kty: "EC", crv: "P-256", x, y, d, ext: true, key_ops: ["sign"] },
  };
}
function normalizeVapidSubject(subject: string) {
  const value = subject.trim();
  if (value.startsWith("mailto:")) return value;
  if (value.startsWith("https://")) return value;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "mailto:" + value;
  throw new Error("VAPID_SUBJECT_FORMAT");
}
async function rows<T>(fetchPage: (from: number, to: number) => PromiseLike<RowResult<T>>, stage: string): Promise<T[]> {
  const output: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) throw new Error(stage);
    const page = data ?? [];
    output.push(...page);
    if (page.length < 1000) return output;
  }
}
function pushHttpStatus(error: unknown): number {
  if (typeof error !== "object" || error === null || !("response" in error)) return 0;
  const response = (error as { response?: unknown }).response;
  if (response && typeof response === "object" && "status" in response) {
    const status = (response as { status?: unknown }).status;
    if (typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599) return status;
  }
  return 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error_code: "METHOD_NOT_ALLOWED", stage: "request" }, 405);
  const expected = Deno.env.get("PUSH_REMINDER_CRON_SECRET");
  const provided = req.headers.get("x-push-reminder-secret");
  if (!expected || !provided || provided !== expected) return json({ error_code: "UNAUTHORIZED", stage: "auth" }, 401);

  let payload: { test_user_id?: unknown } = {};
  try { payload = await req.json(); } catch { return json({ error_code: "INVALID_JSON", stage: "payload" }, 400); }

  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const subject = Deno.env.get("VAPID_SUBJECT");
  if (!publicKey || !privateKey || !subject) return fail("VAPID_CONFIG_MISSING", "vapid_config", 503);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return fail("SUPABASE_CONFIG_MISSING", "supabase_config", 503);

  let stage = "webpush_module_load";
  try {
    const webpush = await import("jsr:@negrel/webpush@0.5.0");

    stage = "vapid_key_import";
    const importedKeys = vapidJwkPair(publicKey, privateKey);
    const vapidKeys = await webpush.importVapidKeys(importedKeys);
    const contactInformation = normalizeVapidSubject(subject);

    stage = "supabase_client_init";
    const db = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

    let week: string | null = null;
    let messageBody = "";
    let testUserId: string | null = null;
    if (Object.prototype.hasOwnProperty.call(payload, "test_user_id")) {
      if (typeof payload.test_user_id !== "string" || !payload.test_user_id.trim()) return json({ error_code: "INVALID_TEST_USER_ID", stage: "payload" }, 400);
      testUserId = payload.test_user_id.trim();
    } else {
      const parisNow = paris(new Date());
      const thisMonday = monday(Number(parisNow.year), Number(parisNow.month), Number(parisNow.day));
      if (parisNow.weekday === "Sun" && parisNow.hour === "20") { week = nextMonday(thisMonday); messageBody = SUNDAY_TEXT; }
      else if (parisNow.weekday === "Thu" && parisNow.hour === "10") { week = thisMonday; messageBody = THURSDAY_TEXT; }
      else return json({ skipped: true, reason: "NOT_SCHEDULED_PARIS_WINDOW" });
    }

    stage = "subscriptions_query";
    let subscriptions: Sub[] = [];
    if (testUserId) {
      subscriptions = await rows<Sub>((from, to) => db.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth").eq("user_id", testUserId).range(from, to), stage);
      messageBody = "Notification de test Repas Ensemble 🍽️";
    } else {
      stage = "members_query";
      const members = await rows<Member>((from, to) => db.from("family_members").select("id,family_id,auth_user_id").not("auth_user_id", "is", null).range(from, to), stage);
      stage = "responses_query";
      const responses = await rows<{ family_id: string; member_id: string; day_index: number; meal_id: string }>((from, to) => db.from("meal_responses").select("family_id,member_id,day_index,meal_id").eq("week_start", week!).gte("day_index", 0).lte("day_index", 6).in("meal_id", ["lunch", "dinner"]).range(from, to), stage);
      const completed = new Map<string, Set<string>>();
      for (const response of responses) {
        const key = response.family_id + ":" + response.member_id;
        const set = completed.get(key) ?? new Set<string>();
        set.add(response.day_index + ":" + response.meal_id);
        completed.set(key, set);
      }
      const userIds = [...new Set(members.filter((member) => (completed.get(member.family_id + ":" + member.id)?.size ?? 0) < 14).map((member) => member.auth_user_id!).filter(Boolean))];
      stage = "subscriptions_query";
      if (userIds.length) subscriptions = await rows<Sub>((from, to) => db.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth").in("user_id", userIds).range(from, to), stage);
    }

    stage = "vapid_server_init";
    const applicationServer = await webpush.ApplicationServer.new({ contactInformation, vapidKeys });

    let sent = 0;
    let failed = 0;
    let deleted = 0;
    let cleanupFailed = false;
    const pushErrors = new Map<string, { http_status: number; cause_code: string; count: number }>();
    for (const subscription of subscriptions) {
      try {
        const subscriber = applicationServer.subscribe({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } } as webpush.PushSubscription);
        await subscriber.pushTextMessage(JSON.stringify({ title: TITLE, body: messageBody, url: APP_URL }), { ttl: 3600, urgency: webpush.Urgency.High });
        sent++;
      } catch (error) {
        const statusCode = pushHttpStatus(error);
        const causeCode = safePushCause(statusCode);
        const key = statusCode + ":" + causeCode;
        const item = pushErrors.get(key) ?? { http_status: statusCode, cause_code: causeCode, count: 0 };
        item.count++;
        pushErrors.set(key, item);
        if (statusCode === 404 || statusCode === 410) {
          stage = "subscription_cleanup";
          const { error: deleteError } = await db.from("push_subscriptions").delete().eq("id", subscription.id);
          if (!deleteError) deleted++;
          else { failed++; cleanupFailed = true; }
        } else failed++;
      }
    }
    const pushErrorSummary = [...pushErrors.values()];
    if (failed > 0) {
      const code = cleanupFailed ? "SUBSCRIPTION_CLEANUP_FAILED" : "PUSH_SEND_FAILED";
      const failureStage = cleanupFailed ? "subscription_cleanup" : "push_send";
      console.error(JSON.stringify({ error_code: code, stage: failureStage, push_errors: pushErrorSummary }));
      return json({ membersConcerned: new Set(subscriptions.map((subscription) => subscription.user_id)).size, sent, failed, subscriptionsDeleted: deleted, error_code: code, stage: failureStage, push_errors: pushErrorSummary }, 502);
    }
    return json({ membersConcerned: new Set(subscriptions.map((subscription) => subscription.user_id)).size, sent, failed, subscriptionsDeleted: deleted, push_errors: pushErrorSummary });
  } catch {
    const codeByStage: Record<string, string> = {
      webpush_module_load: "WEBPUSH_MODULE_LOAD_FAILED",
      vapid_key_import: "VAPID_KEY_INVALID",
      supabase_client_init: "SUPABASE_INIT_FAILED",
      subscriptions_query: "SUBSCRIPTIONS_QUERY_FAILED",
      members_query: "MEMBERS_QUERY_FAILED",
      responses_query: "RESPONSES_QUERY_FAILED",
      vapid_server_init: "VAPID_INIT_FAILED",
      subscription_cleanup: "SUBSCRIPTION_CLEANUP_FAILED",
    };
    return fail(codeByStage[stage] ?? "PROCESS_FAILED", stage, 500);
  }
});
