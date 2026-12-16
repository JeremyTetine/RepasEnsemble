import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import { getShoppingItemSourceKey } from '@/lib/shopping-list';
import { supabase } from '@/lib/supabase';
import { getParisWeek } from '@/lib/week';

type StockLocation = 'frigo' | 'cellier' | 'congelateur';

type StockItem = {
  id: string;
  location: StockLocation;
  name: string;
  quantity: number;
  unit: string | null;
  expiry_date: string | null;
};

const LOCATIONS: { id: StockLocation; label: string }[] = [
  { id: 'frigo', label: 'Frigo' },
  { id: 'cellier', label: 'Cellier' },
  { id: 'congelateur', label: 'Congélateur' },
];

function expiryLabel(dateKey: string | null): { text: string; tone: 'ok' | 'soon' | 'late' } | null {
  if (!dateKey) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(`${dateKey}T00:00:00`);
  const days = Math.round((expiry.getTime() - today.getTime()) / 86_400_000);
  const formatted = expiry.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
  });
  if (days < 0) return { text: `Périmé depuis le ${formatted}`, tone: 'late' };
  if (days === 0) return { text: "À consommer aujourd'hui", tone: 'soon' };
  if (days <= 3) return { text: `À consommer avant le ${formatted}`, tone: 'soon' };
  return { text: `Jusqu'au ${formatted}`, tone: 'ok' };
}

export default function StockScreen() {
  const { currentMember } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const [items, setItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({
    location: 'frigo' as StockLocation,
    name: '',
    quantity: '1',
    unit: '',
    expiry: '',
  });

  const load = useCallback(async () => {
    if (!familyId) return;
    const { data, error: loadError } = await supabase
      .from('family_stock_items')
      .select('id, location, name, quantity, unit, expiry_date')
      .eq('family_id', familyId)
      .order('expiry_date', { ascending: true, nullsFirst: false })
      .order('name');
    if (loadError) {
      setError('Impossible de charger le stock. Réessaie dans un instant.');
    } else {
      setError(null);
      setItems(
        (data || []).map(item => ({
          ...item,
          quantity: Number(item.quantity),
        })) as StockItem[]
      );
    }
    setLoading(false);
  }, [familyId]);

  useEffect(() => {
    void Promise.resolve().then(load);
    if (!familyId) return;
    const channel = supabase
      .channel(`family-stock-${familyId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'family_stock_items',
          filter: `family_id=eq.${familyId}`,
        },
        () => void load()
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [familyId, load]);

  const byLocation = useMemo(() => {
    const grouped = new Map<StockLocation, StockItem[]>();
    for (const location of LOCATIONS) grouped.set(location.id, []);
    for (const item of items) grouped.get(item.location)?.push(item);
    return grouped;
  }, [items]);

  async function addItem() {
    if (!familyId || saving) return;
    const name = draft.name.trim();
    const quantity = Number(draft.quantity.replace(',', '.'));
    const expiry = draft.expiry.trim();
    if (!name || !Number.isFinite(quantity) || quantity < 0) {
      setNotice('Indique un produit et une quantité valide.');
      return;
    }
    if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
      setNotice('La date doit être au format AAAA-MM-JJ, par exemple 2026-12-25.');
      return;
    }
    setSaving(true);
    const { error: insertError } = await supabase
      .from('family_stock_items')
      .insert({
        family_id: familyId,
        location: draft.location,
        name,
        quantity,
        unit: draft.unit.trim() || null,
        expiry_date: expiry || null,
      });
    setSaving(false);
    if (insertError) {
      setNotice("L'ajout a échoué. Réessaie dans un instant.");
      return;
    }
    setNotice(`${name} ajouté au stock.`);
    setDraft(current => ({ ...current, name: '', quantity: '1', unit: '', expiry: '' }));
    void load();
  }

  async function changeQuantity(item: StockItem, delta: number) {
    const quantity = Math.max(0, item.quantity + delta);
    setItems(current =>
      current.map(entry => (entry.id === item.id ? { ...entry, quantity } : entry))
    );
    const { error: updateError } = await supabase
      .from('family_stock_items')
      .update({ quantity, updated_at: new Date().toISOString() })
      .eq('id', item.id);
    if (updateError) {
      setNotice('La quantité n’a pas pu être enregistrée.');
      void load();
    }
  }
  async function deleteItem(item: StockItem) {
    setPendingDelete(null);
    const { error: deleteError } = await supabase
      .from('family_stock_items')
      .delete()
      .eq('id', item.id);
    if (deleteError) {
      setNotice('La suppression a échoué. Réessaie dans un instant.');
      return;
    }
    setItems(current => current.filter(entry => entry.id !== item.id));
    setNotice(`${item.name} retiré du stock.`);
  }

  async function restock(item: StockItem) {
    if (!familyId) return;
    const week = getParisWeek(new Date());
    const unit = item.unit?.trim() || 'unité(s)';
    const { error: upsertError } = await supabase
      .from('weekly_shopping_items')
      .upsert(
        {
          family_id: familyId,
          week_start: week.startKey,
          source_key: getShoppingItemSourceKey(item.name, unit),
          name: item.name,
          quantity: 1,
          unit,
          checked: false,
          is_manual: true,
          is_removed: false,
        },
        { onConflict: 'family_id,week_start,source_key' }
      );
    setNotice(
      upsertError
        ? "L'ajout aux courses a échoué. Réessaie dans un instant."
        : `${item.name} ajouté à la liste de courses de la semaine.`
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.push('/')} style={styles.back}>
        <Text style={styles.backText}>‹ Retour au planning</Text>
      </Pressable>
      <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
      <Text style={styles.title}>Stock de la maison</Text>
      <Text style={styles.subtitle}>
        Ce qui reste dans le frigo, le cellier et le congélateur, partagé avec toute la famille.
      </Text>

      {notice ? (
        <View style={styles.noticeCard}>
          <Text accessibilityRole="alert" style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {!familyId ? (
        <View style={styles.card}>
          <Text style={styles.message}>Aucune famille associée à ce compte.</Text>
        </View>
      ) : loading ? (
        <ActivityIndicator size="large" color="#315B45" />
      ) : error ? (
        <View style={styles.card}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={() => void load()} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Ajouter un produit</Text>
            <View style={styles.locationRow}>
              {LOCATIONS.map(location => (
                <Pressable
                  key={location.id}
                  onPress={() => setDraft(current => ({ ...current, location: location.id }))}
                  style={[
                    styles.locationChip,
                    draft.location === location.id && styles.locationChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.locationChipText,
                      draft.location === location.id && styles.locationChipTextActive,
                    ]}
                  >
                    {location.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={styles.input}
              value={draft.name}
              onChangeText={name => setDraft(current => ({ ...current, name }))}
              placeholder="Nom du produit"
              accessibilityLabel="Nom du produit"
            />
            <View style={styles.formRow}>
              <TextInput
                style={[styles.input, styles.quantityInput]}
                value={draft.quantity}
                onChangeText={quantity => setDraft(current => ({ ...current, quantity }))}
                keyboardType="decimal-pad"
                placeholder="Quantité"
                accessibilityLabel="Quantité"
              />
              <TextInput
                style={[styles.input, styles.unitInput]}
                value={draft.unit}
                onChangeText={unit => setDraft(current => ({ ...current, unit }))}
                placeholder="Unité (kg, L, pièce…)"
                accessibilityLabel="Unité"
              />
              <TextInput
                style={[styles.input, styles.dateInput]}
                value={draft.expiry}
                onChangeText={expiry => setDraft(current => ({ ...current, expiry }))}
                placeholder="Péremption AAAA-MM-JJ"
                accessibilityLabel="Date de péremption"
              />
            </View>
            <Pressable
              onPress={() => void addItem()}
              disabled={saving}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Ajouter au stock</Text>
            </Pressable>
          </View>

          {LOCATIONS.map(location => {
            const locationItems = byLocation.get(location.id) || [];
            return (
              <View key={location.id}>
                <Text style={styles.sectionTitle}>{location.label}</Text>
                <View style={styles.tableHeader}>
                  <Text style={[styles.headerCell, styles.cellName]}>Produit</Text>
                  <Text style={[styles.headerCell, styles.cellQuantity]}>Quantité</Text>
                  <Text style={[styles.headerCell, styles.cellExpiry]}>Péremption</Text>
                </View>
                {locationItems.length === 0 ? (
                  <View style={styles.emptyRow}>
                    <Text style={styles.message}>Rien pour le moment.</Text>
                  </View>
                ) : (
                  locationItems.map(item => {
                    const expiry = expiryLabel(item.expiry_date);
                    return (
                      <View key={item.id} style={styles.row}>
                        <View style={styles.rowTop}>
                          <Text style={[styles.itemName, styles.cellName]}>{item.name}</Text>
                          <View style={[styles.quantityControls, styles.cellQuantity]}>
                            <Pressable
                              onPress={() => void changeQuantity(item, -1)}
                              accessibilityLabel={`Retirer un ${item.name}`}
                              style={styles.stepButton}
                            >
                              <Text style={styles.stepText}>−</Text>
                            </Pressable>
                            <Text style={styles.quantityText}>
                              {item.quantity.toLocaleString('fr-FR', {
                                maximumFractionDigits: 2,
                              })}
                              {item.unit ? ` ${item.unit}` : ''}
                            </Text>
                            <Pressable
                              onPress={() => void changeQuantity(item, 1)}
                              accessibilityLabel={`Ajouter un ${item.name}`}
                              style={styles.stepButton}
                            >
                              <Text style={styles.stepText}>+</Text>
                            </Pressable>
                          </View>
                          <Text
                            style={[
                              styles.expiryText,
                              styles.cellExpiry,
                              expiry?.tone === 'late' && styles.expiryLate,
                              expiry?.tone === 'soon' && styles.expirySoon,
                            ]}
                          >
                            {expiry ? expiry.text : '—'}
                          </Text>
                        </View>
                        <View style={styles.rowActions}>
                          {item.quantity <= 1 ? (
                            <Pressable onPress={() => void restock(item)}>
                              <Text style={styles.restockText}>À racheter → courses</Text>
                            </Pressable>
                          ) : null}
                          {pendingDelete === item.id ? (
                            <>
                              <Pressable onPress={() => void deleteItem(item)}>
                                <Text style={styles.deleteText}>Oui, retirer</Text>
                              </Pressable>
                              <Pressable onPress={() => setPendingDelete(null)}>
                                <Text style={styles.cancelText}>Annuler</Text>
                              </Pressable>
                            </>
                          ) : (
                            <Pressable onPress={() => setPendingDelete(item.id)}>
                              <Text style={styles.deleteText}>Retirer</Text>
                            </Pressable>
                          )}
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            );
          })}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F5EF' },
  content: {
    padding: 18,
    paddingTop: 96,
    paddingBottom: 48,
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
  },
  back: { alignSelf: 'flex-start', marginBottom: 14 },
  backText: { color: '#315B45', fontWeight: '700' },
  eyebrow: {
    color: '#78847B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  title: { color: '#263D32', fontSize: 28, fontWeight: '800' },
  subtitle: { color: '#78847B', lineHeight: 20, marginTop: 8, marginBottom: 14 },
  noticeCard: {
    backgroundColor: '#E9EFE9',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  noticeText: { color: '#315B45', fontWeight: '700' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#E8EDE7',
    padding: 14,
    marginBottom: 6,
  },
  cardTitle: { color: '#263D32', fontSize: 18, fontWeight: '800', marginBottom: 10 },
  message: { color: '#526B59', lineHeight: 20 },
  errorText: { color: '#B45D54', fontWeight: '700', marginBottom: 10 },
  locationRow: { flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  locationChip: {
    backgroundColor: '#EEF0EC',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  locationChipActive: { backgroundColor: '#315B45' },
  locationChipText: { color: '#526B59', fontWeight: '700' },
  locationChipTextActive: { color: '#FFFFFF' },
  input: {
    minHeight: 42,
    borderWidth: 1,
    borderColor: '#E1E8E0',
    borderRadius: 9,
    paddingHorizontal: 10,
    color: '#263D32',
    backgroundColor: '#FFFFFF',
    marginBottom: 8,
  },
  formRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  quantityInput: { flex: 1, minWidth: 80 },
  unitInput: { flex: 1, minWidth: 110 },
  dateInput: { flex: 1.4, minWidth: 150 },
  primaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#315B45',
    borderRadius: 11,
    padding: 12,
  },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '800' },
  sectionTitle: {
    color: '#263D32',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 22,
    marginBottom: 10,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#315B45',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  headerCell: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  cellName: { flex: 2.2, paddingRight: 8 },
  cellQuantity: { flex: 1.6, paddingRight: 8 },
  cellExpiry: { flex: 1.4, textAlign: 'right' },
  emptyRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8EDE7',
    padding: 14,
    marginTop: 8,
  },
  row: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8EDE7',
    padding: 14,
    marginTop: 8,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center' },
  itemName: { color: '#263D32', fontWeight: '700' },
  quantityControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepButton: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: '#E9EFE9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { color: '#315B45', fontWeight: '800', fontSize: 16 },
  quantityText: { color: '#315B45', fontWeight: '800' },
  expiryText: { color: '#526B59', fontSize: 13, fontWeight: '700' },
  expirySoon: { color: '#B7791F' },
  expiryLate: { color: '#B45D54' },
  rowActions: { flexDirection: 'row', gap: 16, marginTop: 10, flexWrap: 'wrap' },
  restockText: { color: '#315B45', fontWeight: '700', fontSize: 13 },
  deleteText: { color: '#A44840', fontWeight: '700', fontSize: 13 },
  cancelText: { color: '#78847B', fontWeight: '700', fontSize: 13 },
});
