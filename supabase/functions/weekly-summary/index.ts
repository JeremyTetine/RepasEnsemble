import { createClient } from 'jsr:@supabase/supabase-js@2';
import { buildWeeklySummary } from '../../../src/lib/weekly-summary.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const cronSecret = Deno.env.get('WEEKLY_CRON_SECRET');
const resendKey = Deno.env.get('RESEND_API_KEY');
const emailFrom = Deno.env.get('WEEKLY_EMAIL_FROM');

function parisWeek(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') value[part.type] = part.value;
  }

  const date = new Date(Date.UTC(+value.year, +value.month - 1, +value.day));
  const weekday = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() + (weekday === 0 ? -6 : 1 - weekday));
  return date.toISOString().slice(0, 10);
}

function isSummaryRetryWindow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') value[part.type] = part.value;
  }

  const hour = Number(value.hour);
  return (
    (value.weekday === 'Sun' && hour >= 18) ||
    (value.weekday === 'Mon' && hour < 2)
  );
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function responseLabel(status: string) {
  switch (status) {
    case 'present':
      return 'Présent';
    case 'absent':
      return 'Absent';
    case 'uncertain':
      return 'Incertain';
    default:
      return 'Sans réponse';
  }
}

function renderEmail(summary: ReturnType<typeof buildWeeklySummary>) {
  const plainText = [
    `Récapitulatif — ${summary.family}`,
    `Semaine du ${summary.weekStart}`,
    `${summary.missingResponses} réponse(s) manquante(s) sur la semaine.`,
    ...summary.slots.flatMap(slot => [
      '',
      `${slot.day} — ${slot.meal}`,
      `Plat prévu : ${slot.plannedDish || 'À définir'}`,
      `Total présent, invités compris : ${slot.totalPeople}`,
      ...slot.responses.map(response =>
        `- ${response.memberName} : ${responseLabel(response.status)}${
          response.guests > 0 ? ` (+ ${response.guests} invité(s))` : ''
        }`
      ),
      `Suggestions : ${slot.suggestions.join(', ') || 'Aucune'}`,
    ]),
    '',
    'Préférences et remarques',
    ...summary.preferences.map(preference => {
      const details = [
        preference.preferences.length
          ? `Préférences : ${preference.preferences.join(', ')}`
          : '',
        preference.allergies.length
          ? `Allergies : ${preference.allergies.join(', ')}`
          : '',
        preference.dislikes.length
          ? `Aliments évités : ${preference.dislikes.join(', ')}`
          : '',
        preference.restrictions.length
          ? `Restrictions : ${preference.restrictions.join(', ')}`
          : '',
        preference.notes || '',
      ].filter(Boolean);
      return `- ${preference.memberName} : ${details.join(' · ') || 'Aucune précision'}`;
    }),
  ].join('\n');

  const html = `
    <main style="font-family:Arial,sans-serif;color:#263D32;max-width:760px;margin:auto">
      <h1>Récapitulatif de la semaine</h1>
      <p><strong>${escapeHtml(summary.family)}</strong> · semaine du ${escapeHtml(summary.weekStart)}</p>
      <p>${summary.missingResponses} réponse(s) manquante(s) sur la semaine.</p>
      ${summary.slots.map(slot => `
        <section style="border-top:1px solid #E1E8E0;padding:12px 0">
          <h2>${escapeHtml(slot.day)} — ${escapeHtml(slot.meal)}</h2>
          <p>Plat prévu : ${escapeHtml(slot.plannedDish || 'À définir')}</p>
          <p><strong>Total présent, invités compris : ${slot.totalPeople}</strong></p>
          <ul>${slot.responses.map(response => `
            <li>${escapeHtml(response.memberName)} : ${escapeHtml(responseLabel(response.status))}${
              response.guests > 0
                ? ` (+ ${response.guests} invité(s))`
                : ''
            }</li>
          `).join('')}</ul>
          <p>Suggestions : ${escapeHtml(slot.suggestions.join(', ') || 'Aucune')}</p>
        </section>
      `).join('')}
      <h2>Préférences et remarques</h2>
      <ul>${summary.preferences.map(preference => {
        const details = [
          preference.preferences.length
            ? `Préférences : ${preference.preferences.join(', ')}`
            : '',
          preference.allergies.length
            ? `Allergies : ${preference.allergies.join(', ')}`
            : '',
          preference.dislikes.length
            ? `Aliments évités : ${preference.dislikes.join(', ')}`
            : '',
          preference.restrictions.length
            ? `Restrictions : ${preference.restrictions.join(', ')}`
            : '',
          preference.notes || '',
        ].filter(Boolean);
        return `<li>${escapeHtml(preference.memberName)} : ${escapeHtml(details.join(' · ') || 'Aucune précision')}</li>`;
      }).join('')}</ul>
    </main>
  `;

  return { html, plainText };
}

function getRetryDelayMinutes(attemptCount: number) {
  return [2, 5, 10, 20, 40, 60][attemptCount - 1] ?? null;
}

Deno.serve(async request => {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }
  if (!supabaseUrl || !serviceRoleKey || !cronSecret) {
    return new Response('Weekly summary service is not configured', {
      status: 500,
    });
  }

  if (request.headers.get('x-weekly-cron-secret') !== cronSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  if (!isSummaryRetryWindow()) {
    return new Response(
      JSON.stringify({
        ok: true,
        skipped: true,
        reason: 'outside Sunday 18:00 Paris send and retry window',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const weekStart = parisWeek();
  let failures = 0;

  try {
    const { data: families, error: familiesError } = await supabase
      .from('families')
      .select('id, name');

    if (familiesError) throw familiesError;

    for (const family of families || []) {
      const { data: claimResult, error: claimError } = await supabase.rpc(
        'claim_weekly_summary_job',
        { p_family_id: family.id, p_week_start: weekStart }
      );
      if (claimError) {
        failures += 1;
        continue;
      }

      const jobId = typeof claimResult === 'string' ? claimResult : null;
      if (!jobId) continue;

      try {
        const { data: job, error: jobError } = await supabase
          .from('weekly_jobs')
          .select(
            'id, attempt_count, summary_sent_at, push_attempted_at, push_error'
          )
          .eq('id', jobId)
          .single();
        if (jobError) throw jobError;

        if (!job.summary_sent_at) {
          if (!resendKey || !emailFrom) {
            throw new Error('Resend email settings are missing');
          }

          const [
            membersResult,
            responsesResult,
            menusResult,
            preferencesResult,
            assignmentsResult,
            recipesResult,
          ] = await Promise.all([
              supabase
                .from('family_members')
                .select('id, name')
                .eq('family_id', family.id),
              supabase
                .from('meal_responses')
                .select('member_id, day_index, meal_id, status, guests, meal_wish')
                .eq('family_id', family.id)
                .eq('week_start', weekStart),
              supabase
                .from('weekly_menus')
                .select('day_index, meal_id, dish')
                .eq('family_id', family.id)
                .eq('week_start', weekStart),
              supabase
                .from('food_preferences')
                .select('member_id, preferences, allergies, dislikes, restrictions, notes')
                .eq('family_id', family.id),
              supabase
                .from('weekly_meal_recipes')
                .select('day_index, meal_id, recipe_id')
                .eq('family_id', family.id)
                .eq('week_start', weekStart),
              supabase
                .from('family_recipes')
                .select('id, name')
                .eq('family_id', family.id),
          ]);

          if (membersResult.error) throw membersResult.error;
          if (responsesResult.error) throw responsesResult.error;
          if (menusResult.error) throw menusResult.error;
          if (preferencesResult.error) throw preferencesResult.error;
          if (assignmentsResult.error) throw assignmentsResult.error;
          if (recipesResult.error) throw recipesResult.error;

          const recipesById = new Map(
            (recipesResult.data || []).map(recipe => [recipe.id, recipe.name])
          );
          const menuBySlot = new Map(
            (menusResult.data || []).map(menu => [
              `${menu.day_index}-${menu.meal_id}`,
              menu.dish?.trim() || '',
            ])
          );
          for (const assignment of assignmentsResult.data || []) {
            const key = `${assignment.day_index}-${assignment.meal_id}`;
            if (!menuBySlot.get(key)) {
              const recipeName = recipesById.get(assignment.recipe_id);
              if (recipeName) menuBySlot.set(key, recipeName);
            }
          }
          const summaryMenus = Array.from(menuBySlot.entries()).map(
            ([key, dish]) => {
              const [dayIndex, mealId] = key.split('-');
              return {
                day_index: Number(dayIndex),
                meal_id: mealId,
                dish,
              };
            }
          );

          const summary = buildWeeklySummary({
            family: family.name,
            weekStart,
            members: membersResult.data || [],
            responses: responsesResult.data || [],
            menus: summaryMenus,
            preferences: preferencesResult.data || [],
          });

          const { error: saveSummaryError } = await supabase
            .from('weekly_summaries')
            .upsert(
              {
                family_id: family.id,
                week_start: weekStart,
                content: summary,
              },
              { onConflict: 'family_id,week_start' }
            );
          if (saveSummaryError) throw saveSummaryError;

          const { data: admins, error: adminsError } = await supabase
            .from('family_members')
            .select('auth_user_id')
            .eq('family_id', family.id)
            .eq('role', 'admin');
          if (adminsError) throw adminsError;
          if (admins?.length !== 1 || !admins[0].auth_user_id) {
            throw new Error('Family must have exactly one linked administrator');
          }

          const { data: adminResult, error: adminError } =
            await supabase.auth.admin.getUserById(admins[0].auth_user_id);
          if (adminError) throw adminError;
          const adminEmail = adminResult.user?.email;
          if (!adminEmail) {
            throw new Error('Family administrator has no email address');
          }

          const email = renderEmail(summary);
          const emailResponse = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendKey}`,
              'Content-Type': 'application/json',
              'Idempotency-Key': `weekly-summary/${family.id}/${weekStart}`,
            },
            body: JSON.stringify({
              from: emailFrom,
              to: [adminEmail],
              subject: `Repas Ensemble — récapitulatif du ${weekStart}`,
              text: email.plainText,
              html: email.html,
            }),
          });
          if (!emailResponse.ok) {
            throw new Error(`Resend request failed with HTTP ${emailResponse.status}`);
          }

          const sentAt = new Date().toISOString();
          const { error: summarySentError } = await supabase
            .from('weekly_summaries')
            .update({ sent_at: sentAt })
            .eq('family_id', family.id)
            .eq('week_start', weekStart);
          if (summarySentError) throw summarySentError;

          const { error: emailStateError } = await supabase
            .from('weekly_jobs')
            .update({
              status: 'summary_ready',
              summary_sent_at: sentAt,
              error: null,
              updated_at: sentAt,
            })
            .eq('id', jobId);
          if (emailStateError) throw emailStateError;
        }

        let pushError: string | null = job.push_error;
        if (!job.push_attempted_at) {
          const { data: pushTokens, error: pushTokensError } = await supabase
            .from('push_tokens')
            .select('token')
            .eq('family_id', family.id)
            .eq('active', true);
          if (pushTokensError) throw pushTokensError;

          const attemptedAt = new Date().toISOString();
          const { error: attemptError } = await supabase
            .from('weekly_jobs')
            .update({ push_attempted_at: attemptedAt })
            .eq('id', jobId)
            .is('push_attempted_at', null);
          if (attemptError) throw attemptError;

          if ((pushTokens || []).length === 0) {
            pushError = 'No active push tokens';
          } else {
            let pushAccepted = false;
            try {
              const pushResponse = await fetch(
                'https://exp.host/--/api/v2/push/send',
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(
                    (pushTokens || []).map(({ token }) => ({
                      to: token,
                      title: 'Récapitulatif de la semaine',
                      body: `Le récapitulatif du ${weekStart} est disponible.`,
                      data: { url: '/shopping-list' },
                      sound: 'default',
                    }))
                  ),
                }
              );
              const pushResult = await pushResponse.json();
              const tickets = Array.isArray(pushResult.data)
                ? pushResult.data
                : [];
              if (
                !pushResponse.ok ||
                tickets.length !== pushTokens.length ||
                tickets.some((ticket: { status?: string }) =>
                  ticket.status !== 'ok'
                )
              ) {
                pushError = 'Push notification was not accepted by Expo';
              } else {
                pushAccepted = true;
              }
            } catch {
              pushError = 'Push notification request failed';
            }
            if (pushAccepted) {
              const { error: pushStateError } = await supabase
                .from('weekly_jobs')
                .update({ push_sent_at: new Date().toISOString() })
                .eq('id', jobId);
              if (pushStateError) throw pushStateError;
            }
          }
        }

        const { error: finishError } = await supabase
          .from('weekly_jobs')
          .update({
            status: 'sent',
            error: null,
            push_error: pushError,
            locked_at: null,
            next_attempt_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', jobId);
        if (finishError) throw finishError;
      } catch (error) {
        failures += 1;
        const { data: retryJob, error: retryQueryError } = await supabase
          .from('weekly_jobs')
          .select('attempt_count')
          .eq('id', jobId)
          .maybeSingle();
        if (retryQueryError) {
          console.error('Unable to read weekly job retry count');
          continue;
        }
        const attemptCount = retryJob?.attempt_count ?? 6;
        const retryMinutes = getRetryDelayMinutes(attemptCount);
        const retryAt =
          retryMinutes === null
            ? null
            : new Date(Date.now() + retryMinutes * 60_000).toISOString();
        const { error: retryStateError } = await supabase
          .from('weekly_jobs')
          .update({
            status: 'failed',
            error:
              error instanceof Error
                ? error.message.slice(0, 1000)
                : 'Unknown weekly summary error',
            locked_at: null,
            next_attempt_at: retryAt,
            updated_at: new Date().toISOString(),
          })
          .eq('id', jobId);
        if (retryStateError) {
          console.error('Unable to persist weekly job failure state');
        }
      }
    }

    if (failures > 0) {
      return new Response(
        JSON.stringify({
          ok: false,
          failures,
          message: 'Failed family jobs were recorded for retry.',
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ ok: true, weekStart }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error(
      'Weekly summary batch failed:',
      error instanceof Error ? error.message : 'unknown error'
    );
    return new Response(
      JSON.stringify({ ok: false, error: 'Weekly summary processing failed' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
});
