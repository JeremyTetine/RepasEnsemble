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
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import { isFamilyAdmin, isReadOnlyMember } from '@/lib/member-access';
import { supabase } from '@/lib/supabase';
import { getParisWeek } from '@/lib/week';

type ShoppingItem = {
  source_key: string;
  name: string;
  quantity: number;
  unit: string;
  checked: boolean;
};

type StockItem = {
  id: string;
  location: string;
  name: string;
  quantity: number;
  unit: string;
  expiry_date: string | null;
};

type Expense = {
  id: string;
  amount: number;
  store: string | null;
  created_by: string | null;
};

const STOCK_LOCATIONS = [
  { id: 'frigo', label: '🧊 Frigo' },
  { id: 'cellier', label: '🫙 Cellier' },
  { id: 'congelateur', label: '❄️ Congélateur' },
] as const;

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function daysUntil(dateKey: string) {
  const today = new Date(`${todayKey()}T12:00:00Z`).getTime();
  const target = new Date(`${dateKey}T12:00:00Z`).getTime();
  return Math.round((target - today) / 86_400_000);
}

function formatDateFr(dateKey: string) {
  const [year, month, day] = dateKey.split('-');
  return `${day}/${month}/${year}`;
}

export default function CoursesScreen() {
  const { currentMember, authUserId } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const readOnly = isReadOnlyMember(currentMember);
  const weekKey = getParisWeek(new Date()).startKey;

  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [itemName, setItemName] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemUnit, setItemUnit] = useState('unité(s)');

  const [stockName, setStockName] = useState('');
  const [stockQty, setStockQty] = useState('1');
  const [stockUnit, setStockUnit] = useState('unité(s)');
  const [stockLocation, setStockLocation] = useState<string>('frigo');
  const [stockExpiry, setStockExpiry] = useState('');

  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseStore, setExpenseStore] = useState('');

  const load = useCallback(async () => {
    if (!familyId) return;
    setLoading(true);
    try {
      const [shopping, stock, expenseRows] = await Promise.all([
        supabase
          .from('weekly_shopping_items')
          .select('source_key, name, quantity, unit, checked')
          .eq('family_id', familyId)
          .eq('week_start', weekKey)
          .eq('is_removed', false)
          .order('name'),
        supabase
          .from('family_stock_items')
          .select('id, location, name, quantity, unit, expiry_date')
          .eq('family_id', familyId)
          .order('expiry_date', { ascending: true, nullsFirst: false }),
        supabase
          .from('shopping_expenses')
          .select('id, amount, store, created_by')
          .eq('family_id', familyId)
          .eq('week_start', weekKey)
          .order('created_at', { ascending: false }),
      ]);

      const queryError = shopping.error || stock.error || expenseRows.error;
      if (queryError) throw queryError;

      setError(null);
      setShoppingItems((shopping.data || []) as ShoppingItem[]);
      setStockItems((stock.data || []) as StockItem[]);
      setExpenses((expenseRows.data || []) as Expense[]);
    } catch {
      setError('Impossible de charger les courses et le stock. Réessaie dans un instant.');
    } finally {
      setLoading(false);
    }
  }, [familyId, weekKey]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const expenseTotal = useMemo(
    () => expenses.reduce((total, row) => total + Number(row.amount || 0), 0),
    [expenses]
  );

  const expiringSoon = useMemo(
    () =>
      stockItems.filter(item => {
        if (!item.expiry_date) return false;
        const left = daysUntil(item.expiry_date);
        return left <= 3;
      }),
    [stockItems]
  );

  function shoppingSourceKey(name: string) {
    return `manual:${name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
  }

  async function saveShoppingItem(
    name: string,
    quantity: number,
    unit: string,
    checked: boolean,
    key: string
  ) {
    if (!familyId || !authUserId) return false;
    const { error: upsertError } = await supabase
      .from('weekly_shopping_items')
      .upsert(
        {
          family_id: familyId,
          week_start: weekKey,
          source_key: key,
          name: name.trim(),
          quantity,
          unit: unit.trim() || 'unité(s)',
          checked,
          is_manual: true,
          is_removed: false,
          last_edited_by: authUserId,
        },
        { onConflict: 'family_id,week_start,source_key' }
      );
    return !upsertError;
  }

  async function addShoppingItem() {
    const name = itemName.trim();
    const quantity = Number(itemQty.replace(',', '.'));
    if (!name || !Number.isFinite(quantity) || quantity <= 0) {
      setError('Indique un article et une quantité positive.');
      return;
    }
    setBusy('add-item');
    setError(null);
    try {
      const key = shoppingSourceKey(name);
      const existing = shoppingItems.find(row => row.source_key === key);
      const ok = await saveShoppingItem(
        name,
        existing ? existing.quantity + quantity : quantity,
        itemUnit,
        existing?.checked ?? false,
        key
      );
      if (!ok) throw new Error('upsert');
      setItemName('');
      setItemQty('1');
      await load();
    } catch {
      setError('Impossible d’ajouter l’article. Réessaie.');
    } finally {
      setBusy(null);
    }
  }

  async function toggleShoppingItem(item: ShoppingItem) {
    if (!familyId || !authUserId) return;
    setBusy(item.source_key);
    try {
      const ok = await saveShoppingItem(
        item.name,
        item.quantity,
        item.unit,
        !item.checked,
        item.source_key
      );
      if (!ok) throw new Error('upsert');
      setShoppingItems(previous =>
        previous.map(row =>
          row.source_key === item.source_key
            ? { ...row, checked: !row.checked }
            : row
        )
      );
    } catch {
      setError('Impossible de mettre à jour la case. Réessaie.');
    } finally {
      setBusy(null);
    }
  }

  async function removeShoppingItem(item: ShoppingItem) {
    if (!familyId || !authUserId) return;
    setBusy(`del-${item.source_key}`);
    try {
      const { error: upsertError } = await supabase
        .from('weekly_shopping_items')
        .upsert(
          {
            family_id: familyId,
            week_start: weekKey,
            source_key: item.source_key,
            name: item.name,
            quantity: item.quantity,
            unit: item.unit,
            checked: item.checked,
            is_manual: true,
            is_removed: true,
            last_edited_by: authUserId,
          },
          { onConflict: 'family_id,week_start,source_key' }
        );
      if (upsertError) throw upsertError;
      setShoppingItems(previous =>
        previous.filter(row => row.source_key !== item.source_key)
      );
    } catch {
      setError('Impossible de retirer l’article. Réessaie.');
    } finally {
      setBusy(null);
    }
  }

  async function addStockItem() {
    const name = stockName.trim();
    const quantity = Number(stockQty.replace(',', '.'));
    if (!familyId || !name || !Number.isFinite(quantity) || quantity <= 0) {
      setError('Indique un article et une quantité positive.');
      return;
    }
    const expiry = stockExpiry.trim();
    if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
      setError('La date de péremption doit être au format AAAA-MM-JJ.');
      return;
    }
    setBusy('add-stock');
    setError(null);
    try {
      const { error: insertError } = await supabase
        .from('family_stock_items')
        .insert({
          family_id: familyId,
          location: stockLocation,
          name,
          quantity,
          unit: stockUnit.trim() || 'unité(s)',
          expiry_date: expiry || null,
        });
      if (insertError) throw insertError;
      setStockName('');
      setStockQty('1');
      setStockExpiry('');
      await load();
    } catch {
      setError('Impossible d’ajouter l’article au stock. Réessaie.');
    } finally {
      setBusy(null);
    }
  }

  async function removeStockItem(item: StockItem) {
    if (!familyId) return;
    setBusy(`stock-${item.id}`);
    try {
      const { error: deleteError } = await supabase
        .from('family_stock_items')
        .delete()
        .eq('id', item.id)
        .eq('family_id', familyId);
      if (deleteError) throw deleteError;
      setStockItems(previous => previous.filter(row => row.id !== item.id));
    } catch {
      setError('Impossible de retirer l’article du stock. Réessaie.');
    } finally {
      setBusy(null);
    }
  }

  async function addExpense() {
    const amount = Number(expenseAmount.replace(',', '.'));
    if (!familyId || !authUserId || !Number.isFinite(amount) || amount <= 0) {
      setError('Indique un montant positif.');
      return;
    }
    setBusy('add-expense');
    setError(null);
    try {
      const { error: insertError } = await supabase
        .from('shopping_expenses')
        .insert({
          family_id: familyId,
          week_start: weekKey,
          amount,
          store: expenseStore.trim() || null,
          items: [],
          created_by: authUserId,
        });
      if (insertError) throw insertError;
      setExpenseAmount('');
      setExpenseStore('');
      await load();
    } catch {
      setError('Impossible d’enregistrer la dépense. Réessaie.');
    } finally {
      setBusy(null);
    }
  }

  async function removeExpense(expense: Expense) {
    if (!familyId) return;
    const isAdmin = isFamilyAdmin(currentMember);
    if (expense.created_by !== authUserId && !isAdmin) return;
    setBusy(`exp-${expense.id}`);
    try {
      const { error: deleteError } = await supabase
        .from('shopping_expenses')
        .delete()
        .eq('id', expense.id)
        .eq('family_id', familyId);
      if (deleteError) throw deleteError;
      setExpenses(previous => previous.filter(row => row.id !== expense.id));
    } catch {
      setError('Impossible de supprimer la dépense. Réessaie.');
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#A16207" />
          <Text style={styles.loadingText}>Chargement…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!familyId) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.message}>Aucune famille associée à ce compte.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const uncheckedCount = shoppingItems.filter(item => !item.checked).length;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
        <Text style={styles.title}>Courses & stock</Text>
        <Text style={styles.subtitle}>
          Liste partagée de la semaine, dates de péremption et budget.
        </Text>

        {error ? (
          <View style={styles.card}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>
          🛒 Liste de courses — {uncheckedCount} article{uncheckedCount > 1 ? 's' : ''} restant{uncheckedCount > 1 ? 's' : ''}
        </Text>
        <View style={styles.card}>
          {shoppingItems.length === 0 ? (
            <Text style={styles.message}>
              Aucun article pour l’instant. Ajoute les courses de la semaine,
              tout le monde voit la même liste.
            </Text>
          ) : (
            shoppingItems.map(item => (
              <View key={item.source_key} style={styles.listRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.checked }}
                  accessibilityLabel={`${item.name}, ${item.checked ? 'coché' : 'non coché'}`}
                  disabled={readOnly || busy === item.source_key}
                  onPress={() => void toggleShoppingItem(item)}
                  style={[styles.checkbox, item.checked && styles.checkboxChecked]}
                >
                  <Text style={styles.checkboxText}>
                    {item.checked ? '✓' : ''}
                  </Text>
                </Pressable>
                <View style={styles.rowInfo}>
                  <Text
                    style={[styles.rowTitle, item.checked && styles.rowTitleDone]}
                  >
                    {item.name}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {item.quantity} {item.unit}
                  </Text>
                </View>
                {!readOnly ? (
                  <Pressable
                    accessibilityLabel={`Retirer ${item.name}`}
                    disabled={busy === `del-${item.source_key}`}
                    onPress={() => void removeShoppingItem(item)}
                  >
                    <Text style={styles.removeText}>Retirer</Text>
                  </Pressable>
                ) : null}
              </View>
            ))
          )}

          {!readOnly ? (
            <View style={styles.addBlock}>
              <TextInput
                style={[styles.input, styles.inputName]}
                value={itemName}
                onChangeText={setItemName}
                placeholder="Article (ex : œufs, riz…)"
                placeholderTextColor="#A8A29E"
              />
              <View style={styles.addRow}>
                <TextInput
                  style={[styles.input, styles.inputQty]}
                  value={itemQty}
                  onChangeText={setItemQty}
                  keyboardType="decimal-pad"
                  placeholder="Qté"
                  placeholderTextColor="#A8A29E"
                />
                <TextInput
                  style={[styles.input, styles.inputUnit]}
                  value={itemUnit}
                  onChangeText={setItemUnit}
                  placeholder="Unité"
                  placeholderTextColor="#A8A29E"
                />
                <Pressable
                  style={[styles.addButton, busy === 'add-item' && styles.addButtonBusy]}
                  disabled={busy === 'add-item'}
                  onPress={() => void addShoppingItem()}
                >
                  <Text style={styles.addButtonText}>Ajouter</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>🥫 Stock & dates de péremption</Text>
        {expiringSoon.length > 0 ? (
          <View style={styles.alertCard}>
            <Text style={styles.alertTitle}>⚠️ À consommer vite</Text>
            {expiringSoon.map(item => {
              const left = item.expiry_date ? daysUntil(item.expiry_date) : 0;
              return (
                <Text key={item.id} style={styles.alertLine}>
                  {item.name} —{' '}
                  {left < 0
                    ? `périmé depuis le ${formatDateFr(item.expiry_date!)}`
                    : left === 0
                      ? 'périt aujourd’hui'
                      : `périt dans ${left} jour${left > 1 ? 's' : ''} (${formatDateFr(item.expiry_date!)})`}
                </Text>
              );
            })}
          </View>
        ) : null}
        <View style={styles.card}>
          {stockItems.length === 0 ? (
            <Text style={styles.message}>
              Stock vide. Ajoute ce que tu as dans le frigo, le cellier ou le
              congélateur pour ne rien oublier.
            </Text>
          ) : (
            stockItems.map(item => {
              const left = item.expiry_date ? daysUntil(item.expiry_date) : null;
              const urgent = left !== null && left <= 3;
              const locationLabel =
                STOCK_LOCATIONS.find(l => l.id === item.location)?.label ||
                item.location;
              return (
                <View key={item.id} style={styles.listRow}>
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle}>
                      {item.name}
                      {urgent ? ' 🔴' : ''}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {locationLabel} · {item.quantity} {item.unit}
                      {item.expiry_date
                        ? ` · périt le ${formatDateFr(item.expiry_date)}`
                        : ''}
                    </Text>
                  </View>
                  {!readOnly ? (
                    <Pressable
                      accessibilityLabel={`Retirer ${item.name} du stock`}
                      disabled={busy === `stock-${item.id}`}
                      onPress={() => void removeStockItem(item)}
                    >
                      <Text style={styles.removeText}>Retirer</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })
          )}

          {!readOnly ? (
            <View style={styles.addBlock}>
              <TextInput
                style={[styles.input, styles.inputName]}
                value={stockName}
                onChangeText={setStockName}
                placeholder="Article en stock (ex : yaourts, riz…)"
                placeholderTextColor="#A8A29E"
              />
              <View style={styles.chipRow}>
                {STOCK_LOCATIONS.map(location => (
                  <Pressable
                    key={location.id}
                    style={[
                      styles.chip,
                      stockLocation === location.id && styles.chipActive,
                    ]}
                    onPress={() => setStockLocation(location.id)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        stockLocation === location.id && styles.chipTextActive,
                      ]}
                    >
                      {location.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.addRow}>
                <TextInput
                  style={[styles.input, styles.inputQty]}
                  value={stockQty}
                  onChangeText={setStockQty}
                  keyboardType="decimal-pad"
                  placeholder="Qté"
                  placeholderTextColor="#A8A29E"
                />
                <TextInput
                  style={[styles.input, styles.inputUnit]}
                  value={stockUnit}
                  onChangeText={setStockUnit}
                  placeholder="Unité"
                  placeholderTextColor="#A8A29E"
                />
                <TextInput
                  style={[styles.input, styles.inputDate]}
                  value={stockExpiry}
                  onChangeText={setStockExpiry}
                  placeholder="AAAA-MM-JJ"
                  placeholderTextColor="#A8A29E"
                  autoCapitalize="none"
                />
              </View>
              <Pressable
                style={[styles.addButton, busy === 'add-stock' && styles.addButtonBusy]}
                disabled={busy === 'add-stock'}
                onPress={() => void addStockItem()}
              >
                <Text style={styles.addButtonText}>Ajouter au stock</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>💶 Budget courses de la semaine</Text>
        <View style={styles.card}>
          <Text style={styles.expenseTotal}>
            Total : {expenseTotal.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €
          </Text>
          {expenses.length === 0 ? (
            <Text style={styles.message}>
              Aucune dépense enregistrée cette semaine.
            </Text>
          ) : (
            expenses.map(expense => {
              const canDelete =
                expense.created_by === authUserId ||
                isFamilyAdmin(currentMember);
              return (
                <View key={expense.id} style={styles.listRow}>
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle}>
                      {Number(expense.amount).toLocaleString('fr-FR', {
                        maximumFractionDigits: 2,
                      })}{' '}
                      €
                    </Text>
                    <Text style={styles.rowMeta}>
                      {expense.store || 'Courses'}
                    </Text>
                  </View>
                  {canDelete && !readOnly ? (
                    <Pressable
                      accessibilityLabel="Supprimer cette dépense"
                      disabled={busy === `exp-${expense.id}`}
                      onPress={() => void removeExpense(expense)}
                    >
                      <Text style={styles.removeText}>Supprimer</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })
          )}

          {!readOnly ? (
            <View style={styles.addBlock}>
              <View style={styles.addRow}>
                <TextInput
                  style={[styles.input, styles.inputQty]}
                  value={expenseAmount}
                  onChangeText={setExpenseAmount}
                  keyboardType="decimal-pad"
                  placeholder="Montant (€)"
                  placeholderTextColor="#A8A29E"
                />
                <TextInput
                  style={[styles.input, styles.inputUnit]}
                  value={expenseStore}
                  onChangeText={setExpenseStore}
                  placeholder="Magasin (optionnel)"
                  placeholderTextColor="#A8A29E"
                />
                <Pressable
                  style={[styles.addButton, busy === 'add-expense' && styles.addButtonBusy]}
                  disabled={busy === 'add-expense'}
                  onPress={() => void addExpense()}
                >
                  <Text style={styles.addButtonText}>Ajouter</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/planning' as never)}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>Retour au planning</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  content: {
    padding: 18,
    paddingTop: 96,
    paddingBottom: 44,
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  loadingText: { color: '#78847B', marginTop: 10 },
  eyebrow: {
    color: '#78847B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: { color: '#24352B', fontSize: 28, fontWeight: '800', marginTop: 4 },
  subtitle: {
    color: '#78847B',
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 18,
  },
  sectionTitle: {
    color: '#24352B',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 10,
    marginBottom: 10,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 14,
    marginBottom: 8,
  },
  alertCard: {
    backgroundColor: '#FFF7ED',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#FDBA74',
    padding: 14,
    marginBottom: 10,
  },
  alertTitle: { color: '#9A3412', fontWeight: '800', fontSize: 14, marginBottom: 6 },
  alertLine: { color: '#7C2D12', fontSize: 13, marginTop: 2 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3EDE0',
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#A16207',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: '#A16207', borderColor: '#A16207' },
  checkboxText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  rowInfo: { flex: 1 },
  rowTitle: { color: '#24352B', fontWeight: '700', fontSize: 14 },
  rowTitleDone: { textDecorationLine: 'line-through', color: '#A8A29E' },
  rowMeta: { color: '#78847B', fontSize: 12, marginTop: 2 },
  removeText: { color: '#9B453E', fontWeight: '700', fontSize: 12 },
  addBlock: { marginTop: 10, gap: 8 },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E7E5E4',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#FAFAF9',
  },
  chipActive: { backgroundColor: '#FEF3C7', borderColor: '#A16207' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#57534E' },
  chipTextActive: { color: '#78350F' },
  input: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E7E5E4',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: '#1C1917',
  },
  inputName: { flex: 1 },
  inputQty: { width: 74 },
  inputUnit: { flex: 1 },
  inputDate: { width: 110 },
  addButton: {
    backgroundColor: '#A16207',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  addButtonBusy: { opacity: 0.6 },
  addButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  expenseTotal: {
    color: '#24352B',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 8,
  },
  message: { color: '#78847B', fontSize: 14, lineHeight: 20 },
  errorText: { color: '#9B453E', fontWeight: '700' },
  backButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#F3E7C8',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginTop: 14,
  },
  backButtonText: { color: '#A16207', fontWeight: '700' },
});
