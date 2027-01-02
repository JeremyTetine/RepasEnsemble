import { supabase } from '@/lib/supabase';
import { authStorage } from '@/lib/auth-storage';

export interface PollSlotInput {
  label: string;
  eventDate: string | null;
}

export interface PollSlot {
  id: string;
  position: number;
  label: string;
  event_date: string | null;
}

export interface PollResponse {
  slot_id: string;
  // Transitoire (lot 2-B étape 1) : présent tant que l'étape 2 SQL
  // n'est pas appliquée, absent ensuite. Ne plus s'y fier pour
  // identifier ses réponses : utiliser `mine` quand il est présent.
  respondent_id?: string;
  mine?: boolean;
  name: string;
  status: 'present' | 'absent';
  guests: number;
}

export interface PollEvent {
  id: string;
  title: string;
  created_at: string;
  slots: PollSlot[];
  responses: PollResponse[];
}

const RESPONDENT_ID_KEY = 'event_poll_respondent_id';
const RESPONDENT_NAME_KEY = 'event_poll_name';

function randomId(): string {
  const cryptoObj = globalThis.crypto as Crypto | undefined;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();
  // Repli déterministe suffisant pour un identifiant local.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function newPollToken(): string {
  return randomId();
}

/** Identifiant stable de l'appareil : permet de modifier sa réponse plus tard. */
export async function getRespondentId(): Promise<string> {
  const existing = await authStorage.getItem(RESPONDENT_ID_KEY);
  if (existing) return existing;
  const id = randomId();
  await authStorage.setItem(RESPONDENT_ID_KEY, id);
  return id;
}

export async function getStoredName(): Promise<string> {
  return (await authStorage.getItem(RESPONDENT_NAME_KEY)) ?? '';
}

export async function storeName(name: string): Promise<void> {
  await authStorage.setItem(RESPONDENT_NAME_KEY, name);
}

function rpcError(error: { message?: string } | null): Error {
  return new Error(error?.message ?? 'Erreur réseau. Réessaie.');
}

export async function createEventPoll(
  token: string,
  title: string,
  slots: PollSlotInput[]
): Promise<{ id: string } | null> {
  const { data, error } = await supabase.rpc('create_event_poll', {
    p_token: token,
    p_title: title,
    p_slots: slots.map((s, i) => ({
      position: i + 1,
      label: s.label,
      event_date: s.eventDate ?? '',
    })),
  });
  if (error) throw rpcError(error);
  return typeof data === 'string' ? { id: data } : null;
}

export async function getEventPoll(
  token: string,
  respondentId?: string | null
): Promise<PollEvent | null> {
  const { data, error } = await supabase.rpc('get_event_poll', {
    p_token: token,
    // Lot 2-B étape 1 : permet au serveur de marquer `mine` sans
    // exposer les respondent_id des autres répondants.
    p_respondent_id: respondentId ?? null,
  });
  if (error) throw rpcError(error);
  return (data as PollEvent | null) ?? null;
}

export interface SaveResponseInput {
  token: string;
  slotId: string;
  respondentId: string;
  name: string;
  status: 'present' | 'absent';
  guests: number;
}

export async function savePollResponse(
  input: SaveResponseInput
): Promise<{ ok: boolean; message?: string }> {
  const { data, error } = await supabase.rpc('save_event_poll_response', {
    p_token: input.token,
    p_slot_id: input.slotId,
    p_respondent_id: input.respondentId,
    p_name: input.name,
    p_status: input.status,
    p_guests: input.guests,
  });
  if (error) throw rpcError(error);
  return (data as { ok: boolean; message?: string }) ?? { ok: false };
}

export async function deletePollResponse(input: {
  token: string;
  slotId: string;
  respondentId: string;
}): Promise<{ ok: boolean; message?: string }> {
  const { data, error } = await supabase.rpc('delete_event_poll_response', {
    p_token: input.token,
    p_slot_id: input.slotId,
    p_respondent_id: input.respondentId,
  });
  if (error) throw rpcError(error);
  return (data as { ok: boolean; message?: string }) ?? { ok: false };
}
