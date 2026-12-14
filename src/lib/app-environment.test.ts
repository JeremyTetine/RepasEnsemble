import { describe, expect, it } from 'vitest';
import {
  assertSupabaseEnvironment,
  PREVIEW_APP_ORIGIN,
  STAGING_SUPABASE_URL,
} from './app-environment';

describe('assertSupabaseEnvironment', () => {
  it('accepts the Preview origin only with the staging Supabase project', () => {
    expect(() =>
      assertSupabaseEnvironment({
        appEnvironment: 'preview',
        appUrl: `${PREVIEW_APP_ORIGIN}/`,
        supabaseUrl: STAGING_SUPABASE_URL,
        runtimeOrigin: PREVIEW_APP_ORIGIN,
      })
    ).not.toThrow();
  });

  it('rejects production Supabase when the app is in Preview', () => {
    expect(() =>
      assertSupabaseEnvironment({
        appEnvironment: 'preview',
        appUrl: PREVIEW_APP_ORIGIN,
        supabaseUrl: 'https://wrong-project.supabase.co',
      })
    ).toThrow('projet Supabase staging');
  });

  it('fails closed when the Preview app URL is missing', () => {
    expect(() =>
      assertSupabaseEnvironment({
        appEnvironment: 'preview',
        supabaseUrl: STAGING_SUPABASE_URL,
        runtimeOrigin: PREVIEW_APP_ORIGIN,
      })
    ).toThrow('configurée explicitement');
  });
});
