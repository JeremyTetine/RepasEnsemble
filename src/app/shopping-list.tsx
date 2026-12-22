import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import {
  buildShoppingList,
  EditableShoppingItem,
  getShoppingItemSourceKey,
  mergeShoppingListState,
  SavedShoppingItem,
  ShoppingMeal,
  ShoppingRecipe,
} from '@/lib/shopping-list';
import { getParisWeek } from '@/lib/week';
import { MEALS } from '@/lib/meals';
import { supabase } from '@/lib/supabase';
import { SURVEY_DAYS } from '@/lib/survey-slots';
import {
  buildShoppingListMessage,
  buildSmsShoppingUrl,
  buildWhatsAppShoppingUrl,
} from '@/lib/shopping-list-share';

type MealResponseRow = {
  day_index: number;
  meal_id: string;
  status: string;
  guests: number | null;
};

type WeeklyMenuRow = {
  day_index: number;
  meal_id: string;
  dish: string | null;
};

type AssignmentRow = {
  day_index: number;
  meal_id: string;
  recipe_id: string;
};

type RecipeRow = {
  id: string;
  name: string;
  base_servings: number;
  verified: boolean;
};

type IngredientRow = {
  recipe_id: string;
  name: string;
  quantity: number;
  unit: string;
};

type SavedShoppingItemRow = {
  source_key: string;
  name: string;
  quantity: number;
  unit: string;
  checked: boolean;
  is_manual: boolean;
  is_removed: boolean;
};

const DAYS = SURVEY_DAYS;
export default function ShoppingListScreen() {
  const { currentMember } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const [now, setNow] = useState(() => new Date());
  const week = getParisWeek(now);
  const [meals, setMeals] = useState<ShoppingMeal[]>([]);
  const [unplannedMeals, setUnplannedMeals] = useState<
    { day: string; meal: string; people: number }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [savedListItems, setSavedListItems] = useState<SavedShoppingItem[]>([]);
  const [editingItem, setEditingItem] = useState<EditableShoppingItem | null>(null);
  const [manualDraft, setManualDraft] = useState({
    name: '',
    quantity: '1',
    unit: 'unité(s)',
  });
  const [savingItemKey, setSavingItemKey] = useState<string | null>(null);
  const [listActionError, setListActionError] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!familyId) return;
    try {
      const [
        responsesResult,
        menusResult,
        assignmentsResult,
        recipesResult,
        ingredientsResult,
        savedItemsResult,
      ] = await Promise.all([
        supabase
          .from('meal_responses')
          .select('day_index, meal_id, status, guests')
          .eq('family_id', familyId)
          .eq('week_start', week.startKey),
        supabase
          .from('weekly_menus')
          .select('day_index, meal_id, dish')
          .eq('family_id', familyId)
          .eq('week_start', week.startKey),
        supabase
          .from('weekly_meal_recipes')
          .select('day_index, meal_id, recipe_id')
          .eq('family_id', familyId)
          .eq('week_start', week.startKey),
        supabase
          .from('family_recipes')
          .select('id, name, base_servings, verified')
          .eq('family_id', familyId),
        supabase
          .from('recipe_ingredients')
          .select('recipe_id, name, quantity, unit')
          .eq('family_id', familyId)
          .order('position'),
        supabase
          .from('weekly_shopping_items')
          .select('source_key, name, quantity, unit, checked, is_manual, is_removed')
          .eq('family_id', familyId)
          .eq('week_start', week.startKey),
      ]);

      const queryError =
        responsesResult.error ||
        menusResult.error ||
        assignmentsResult.error ||
        recipesResult.error ||
        ingredientsResult.error ||
        savedItemsResult.error;
      if (queryError) throw queryError;

      setError(null);
      setMigrationMissing(false);
      const responses = (responsesResult.data || []) as MealResponseRow[];
      const menus = (menusResult.data || []) as WeeklyMenuRow[];
      const assignments = (assignmentsResult.data || []) as AssignmentRow[];
      const recipes = (recipesResult.data || []) as RecipeRow[];
      const ingredients = (ingredientsResult.data || []) as IngredientRow[];
      const savedItems = (savedItemsResult.data || []) as SavedShoppingItemRow[];
      setSavedListItems(savedItems.map(item => ({
        sourceKey: item.source_key,
        name: item.name,
        quantity: Number(item.quantity),
        unit: item.unit,
        checked: item.checked,
        manual: item.is_manual,
        removed: item.is_removed,
      })));
      const recipeById = new Map<string, ShoppingRecipe>(
        recipes.map(recipe => [
          recipe.id,
          {
            id: recipe.id,
            name: recipe.name,
            baseServings: recipe.base_servings,
            verified: recipe.verified,
            ingredients: ingredients
              .filter(ingredient => ingredient.recipe_id === recipe.id)
              .map(({ name, quantity, unit }) => ({ name, quantity, unit })),
          },
        ])
      );

      const nextMeals: ShoppingMeal[] = [];
      const nextUnplanned: { day: string; meal: string; people: number }[] = [];
      for (let dayIndex = 0; dayIndex < DAYS.length; dayIndex += 1) {
        for (const meal of MEALS) {
          const attendance = responses.filter(
            response =>
              response.day_index === dayIndex &&
              response.meal_id === meal.id
          );
          const people = attendance.reduce(
            (total, response) =>
              total +
              (response.status === 'present'
                ? 1 + Math.max(0, Math.trunc(response.guests || 0))
                : 0),
            0
          );
          const menu = menus.find(
            item => item.day_index === dayIndex && item.meal_id === meal.id
          );
          const assignment = assignments.find(
            item => item.day_index === dayIndex && item.meal_id === meal.id
          );
          const recipe = assignment
            ? recipeById.get(assignment.recipe_id) || null
            : null;
          const dish = menu?.dish?.trim() || recipe?.name || '';

          if (people > 0 && !dish) {
            nextUnplanned.push({
              day: DAYS[dayIndex],
              meal: meal.label,
              people,
            });
          } else if (dish) {
            nextMeals.push({
              day: DAYS[dayIndex],
              meal: meal.label,
              people,
              dish,
              recipe,
            });
          }
        }
      }

      setMeals(nextMeals);
      setUnplannedMeals(nextUnplanned);
    } catch (loadError) {
      const queryError = loadError as { code?: string; message?: string };
      if (
        queryError.code === 'PGRST205' ||
        queryError.code === '42P01'
      ) {
        setMigrationMissing(true);
      } else {
        setError(queryError.message || 'Impossible de calculer les courses.');
      }
    } finally {
      setLoading(false);
    }
  }, [familyId, week.startKey]);

  useEffect(() => {
    void Promise.resolve().then(load);
    if (!familyId) return;

    const channel = supabase
      .channel(`shopping-list-${familyId}-${week.startKey}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'meal_responses',
          filter: `family_id=eq.${familyId}`,
        },
        () => void load()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'weekly_menus',
          filter: `family_id=eq.${familyId}`,
        },
        () => void load()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'weekly_meal_recipes',
          filter: `family_id=eq.${familyId}`,
        },
        () => void load()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'weekly_shopping_items',
          filter: `family_id=eq.${familyId}`,
        },
        () => void load()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [familyId, load, week.startKey]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const generatedResult = useMemo(() => buildShoppingList(meals), [meals]);
  const listItems = useMemo(
    () => mergeShoppingListState(generatedResult.items, savedListItems),
    [generatedResult.items, savedListItems]
  );

  async function saveListItem(item: EditableShoppingItem): Promise<boolean> {
    if (!familyId) return false;
    setSavingItemKey(item.sourceKey);
    setListActionError(null);
    try {
      const row = {
        family_id: familyId,
        week_start: week.startKey,
        source_key: item.sourceKey,
        name: item.name.trim(),
        quantity: item.quantity,
        unit: item.unit.trim(),
        checked: item.checked,
        is_manual: item.manual,
        is_removed: item.removed,
      };
      const { error: saveError } = await supabase
        .from('weekly_shopping_items')
        .upsert(row, {
          onConflict: 'family_id,week_start,source_key',
        });
      if (saveError) throw saveError;

      setSavedListItems(current => [
        ...current.filter(saved => saved.sourceKey !== item.sourceKey),
        {
          sourceKey: item.sourceKey,
          name: row.name,
          quantity: row.quantity,
          unit: row.unit,
          checked: row.checked,
          manual: row.is_manual,
          removed: row.is_removed,
        },
      ]);
      setEditingItem(null);
      return true;
    } catch (saveError) {
      const queryError = saveError as { message?: string };
      setListActionError(
        queryError.message || 'Impossible d’enregistrer cette liste partagée.'
      );
      return false;
    } finally {
      setSavingItemKey(null);
    }
  }

  async function addManualItem() {
    const name = manualDraft.name.trim();
    const quantity = Number(manualDraft.quantity.replace(',', '.'));
    if (!name || !Number.isFinite(quantity) || quantity <= 0) {
      setListActionError('Indique un article et une quantité positive.');
      return;
    }

    const saved = await saveListItem({
      sourceKey: getShoppingItemSourceKey(name, manualDraft.unit),
      name,
      quantity,
      unit: manualDraft.unit.trim(),
      checked: false,
      manual: true,
      removed: false,
    });
    if (saved) {
      setManualDraft({ name: '', quantity: '1', unit: 'unité(s)' });
    }
  }

  const shoppingMessage = useMemo(
    () =>
      buildShoppingListMessage(
        listItems,
        `semaine du ${week.startKey} au ${week.endKey}`
      ),
    [listItems, week.startKey, week.endKey]
  );

  async function shareShoppingList() {
    setShareError(null);
    setShareNotice(null);
    try {
      if (Platform.OS === 'web') {
        const nav = navigator as Navigator & {
          share?: (data: { text: string }) => Promise<void>;
          clipboard?: { writeText?: (text: string) => Promise<void> };
        };
        if (nav.share) {
          try {
            await nav.share({ text: shoppingMessage });
            return;
          } catch (error) {
            if (error instanceof Error && error.name === 'AbortError') return;
          }
        }
        if (nav.clipboard?.writeText) {
          await nav.clipboard.writeText(shoppingMessage);
          setShareNotice(
            'Message copié. Colle-le dans WhatsApp ou SMS pour l’envoyer.'
          );
          return;
        }
        setShareError(
          'Le partage n’est pas disponible ici. Utilise WhatsApp ou SMS.'
        );
        return;
      }

      await Share.share({ message: shoppingMessage });
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setShareError(
        detail
          ? `Partage impossible : ${detail}`
          : 'Partage impossible. Réessaie dans un instant.'
      );
    }
  }

  function openShoppingChannel(channel: 'whatsapp' | 'sms') {
    setShareError(null);
    setShareNotice(null);
    const target =
      channel === 'whatsapp'
        ? buildWhatsAppShoppingUrl(shoppingMessage)
        : buildSmsShoppingUrl(shoppingMessage);

    try {
      if (Platform.OS === 'web') {
        window.open(
          target,
          channel === 'whatsapp' ? '_blank' : '_self',
          'noopener'
        );
        return;
      }
      void Linking.openURL(target).catch(error => {
        const detail = error instanceof Error ? error.message : '';
        setShareError(
          detail
            ? `Impossible d’ouvrir ${
                channel === 'whatsapp' ? 'WhatsApp' : 'Messages'
              } : ${detail}`
            : `Impossible d’ouvrir ${
                channel === 'whatsapp' ? 'WhatsApp' : 'Messages'
              }.`
        );
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setShareError(
        detail
          ? `Impossible d’ouvrir le lien : ${detail}`
          : 'Impossible d’ouvrir le lien.'
      );
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.push('/')} style={styles.back}>
        <Text style={styles.backText}>‹ Retour au planning</Text>
      </Pressable>
      <Text style={styles.title}>Liste de courses</Text>
      <Text style={styles.subtitle}>
        Période du {week.startKey} au {week.endKey}. Quantités calculées sur les personnes présentes, invités compris.
      </Text>

      {currentMember?.role === 'admin' && familyId ? (
        <Pressable
          onPress={() => router.push('/recipes')}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Gérer les recettes et affectations</Text>
        </Pressable>
      ) : null}
      {listActionError ? (
        <View style={styles.warningCard}>
          <Text accessibilityRole="alert" style={styles.error}>
            {listActionError}
          </Text>
        </View>
      ) : null}

      {!familyId ? (
        <View style={styles.card}>
          <Text style={styles.message}>Aucune famille associée à ce compte.</Text>
        </View>
      ) : loading ? (
        <ActivityIndicator size="large" color="#1D4ED8" />
      ) : migrationMissing ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Liste non disponible</Text>
          <Text style={styles.message}>
            La migration locale des recettes et de la liste de courses doit d’abord être vérifiée puis appliquée sur Supabase.
          </Text>
        </View>
      ) : error ? (
        <View style={styles.card}>
          <Text style={styles.error}>{error}</Text>
          <Pressable onPress={() => void load()} style={styles.button}>
            <Text style={styles.buttonText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {unplannedMeals.length > 0 ? (
            <View style={styles.warningCard}>
              <Text style={styles.warningTitle}>Repas sans plat défini</Text>
              {unplannedMeals.map(item => (
                <Text key={`${item.day}-${item.meal}`} style={styles.message}>
                  {item.day} — {item.meal} · {item.people} personne(s)
                </Text>
              ))}
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Ingrédients nécessaires</Text>
            {listItems.length === 0 ? (
              <Text style={styles.message}>
                Aucun article. Affecte une recette vérifiée ou ajoute un article manuellement.
              </Text>
            ) : (
              listItems.map(item => (
                <View key={item.sourceKey} style={styles.listRow}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: item.checked }}
                    accessibilityLabel={`${item.name}, ${item.checked ? 'coché' : 'non coché'}`}
                    onPress={() => void saveListItem({
                      ...item,
                      checked: !item.checked,
                    })}
                    disabled={savingItemKey === item.sourceKey}
                    style={[
                      styles.checkbox,
                      item.checked && styles.checkboxChecked,
                    ]}
                  >
                    <Text style={styles.checkboxText}>
                      {item.checked ? '✓' : ''}
                    </Text>
                  </Pressable>

                  {editingItem?.sourceKey === item.sourceKey ? (
                    <View style={styles.editFields}>
                      <TextInput
                        style={styles.itemInput}
                        value={editingItem.name}
                        onChangeText={name =>
                          setEditingItem(current =>
                            current ? { ...current, name } : current
                          )
                        }
                        placeholder="Article"
                        accessibilityLabel="Nom de l’article"
                      />
                      <View style={styles.editQuantityRow}>
                        <TextInput
                          style={[styles.itemInput, styles.quantityInput]}
                          value={String(editingItem.quantity)}
                          onChangeText={value =>
                            setEditingItem(current =>
                              current
                                ? {
                                    ...current,
                                    quantity: Number(value.replace(',', '.')) || 0,
                                  }
                                : current
                            )
                          }
                          keyboardType="decimal-pad"
                          accessibilityLabel="Quantité"
                        />
                        <TextInput
                          style={[styles.itemInput, styles.unitInput]}
                          value={editingItem.unit}
                          onChangeText={unit =>
                            setEditingItem(current =>
                              current ? { ...current, unit } : current
                            )
                          }
                          placeholder="Unité"
                          accessibilityLabel="Unité"
                        />
                      </View>
                      <View style={styles.itemActions}>
                        <Pressable
                          onPress={() => void saveListItem({
                            ...editingItem,
                            manual: true,
                          })}
                          disabled={savingItemKey === item.sourceKey}
                        >
                          <Text style={styles.itemAction}>Enregistrer</Text>
                        </Pressable>
                        <Pressable onPress={() => setEditingItem(null)}>
                          <Text style={styles.cancelAction}>Annuler</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <>
                      <View style={styles.itemDetails}>
                        <Text
                          style={[
                            styles.ingredientName,
                            item.checked && styles.checkedText,
                          ]}
                        >
                          {item.name}
                        </Text>
                        <Text style={styles.quantity}>
                          {item.quantity.toLocaleString('fr-FR', {
                            maximumFractionDigits: 2,
                          })} {item.unit}
                        </Text>
                      </View>
                      <View style={styles.itemActions}>
                        <Pressable
                          onPress={() => setEditingItem(item)}
                          accessibilityLabel={`Modifier ${item.name}`}
                        >
                          <Text style={styles.itemAction}>Modifier</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => void saveListItem({
                            ...item,
                            checked: false,
                            removed: true,
                          })}
                          accessibilityLabel={`Retirer ${item.name} de la liste`}
                        >
                          <Text style={styles.cancelAction}>Retirer</Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </View>
              ))
            )}
            <Text style={styles.addTitle}>Ajouter un article</Text>
            <TextInput
              style={styles.itemInput}
              value={manualDraft.name}
              onChangeText={name =>
                setManualDraft(current => ({ ...current, name }))
              }
              placeholder="Nom de l’article"
              accessibilityLabel="Nouvel article"
            />
            <View style={styles.editQuantityRow}>
              <TextInput
                style={[styles.itemInput, styles.quantityInput]}
                value={manualDraft.quantity}
                onChangeText={quantity =>
                  setManualDraft(current => ({ ...current, quantity }))
                }
                keyboardType="decimal-pad"
                placeholder="Quantité"
                accessibilityLabel="Quantité du nouvel article"
              />
              <TextInput
                style={[styles.itemInput, styles.unitInput]}
                value={manualDraft.unit}
                onChangeText={unit =>
                  setManualDraft(current => ({ ...current, unit }))
                }
                placeholder="Unité"
                accessibilityLabel="Unité du nouvel article"
              />
            </View>
            <Pressable
              onPress={() => void addManualItem()}
              disabled={savingItemKey !== null}
              style={styles.addButton}
            >
              <Text style={styles.secondaryButtonText}>Ajouter à la liste partagée</Text>
            </Pressable>
          </View>

          {listItems.length > 0 ? (
            <View style={styles.shareCard}>
              <Text style={styles.shareTitle}>📤 Envoyer la liste</Text>
              <Text style={styles.shareHint}>
                Les articles non cochés sont envoyés par message, prêts pour le magasin.
              </Text>
              {shareNotice ? (
                <Text style={styles.shareNotice}>{shareNotice}</Text>
              ) : null}
              {shareError ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {shareError}
                </Text>
              ) : null}
              <View style={styles.shareButtons}>
                <Pressable
                  style={[styles.shareButton, styles.shareButtonPrimary]}
                  onPress={() => openShoppingChannel('whatsapp')}
                >
                  <Text style={styles.shareButtonPrimaryText}>WhatsApp</Text>
                </Pressable>
                <Pressable
                  style={styles.shareButton}
                  onPress={() => openShoppingChannel('sms')}
                >
                  <Text style={styles.shareButtonText}>SMS</Text>
                </Pressable>
                <Pressable
                  style={styles.shareButton}
                  onPress={() => void shareShoppingList()}
                >
                  <Text style={styles.shareButtonText}>Partager…</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {generatedResult.review.length > 0 ? (
            <View style={styles.warningCard}>
              <Text style={styles.warningTitle}>À vérifier avant le drive</Text>
              {generatedResult.review.map(item => (
                <Text
                  key={`${item.day}-${item.meal}-${item.reason}`}
                  style={styles.message}
                >
                  {item.day} — {item.meal} · {item.dish} :{' '}
                  {item.reason === 'missing_recipe'
                    ? 'aucune recette de référence affectée'
                    : 'recette non vérifiée'}
                </Text>
              ))}
              <Text style={styles.hint}>
                Ces plats ne sont pas inclus dans les quantités. Une recette proposée doit être vérifiée par l’administrateur avant validation de la liste.
              </Text>
            </View>
          ) : null}

          {meals.length === 0 && unplannedMeals.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.message}>
                Aucun repas avec un plat et une présence confirmée sur cette période.
              </Text>
            </View>
          ) : null}

          <Pressable onPress={() => void load()} style={styles.button}>
            <Text style={styles.buttonText}>Actualiser la liste</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#EEF5FE' },
  content: { padding: 20, paddingTop: 96, paddingBottom: 48 },
  back: { alignSelf: 'flex-start', marginBottom: 14 },
  backText: { color: '#1D4ED8', fontWeight: '700' },
  title: { color: '#24352B', fontSize: 28, fontWeight: '800' },
  subtitle: { color: '#78847B', lineHeight: 20, marginTop: 8, marginBottom: 14 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E4EFFB',
    padding: 16,
    marginTop: 14,
  },
  warningCard: {
    backgroundColor: '#FFF6E0',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EADCB9',
    padding: 16,
    marginTop: 14,
  },
  cardTitle: { color: '#24352B', fontSize: 18, fontWeight: '800', marginBottom: 8 },
  warningTitle: { color: '#8C682A', fontSize: 16, fontWeight: '800' },
  message: { color: '#44536B', lineHeight: 20, marginTop: 8 },
  error: { color: '#D64541', fontWeight: '700' },
  hint: { color: '#78847B', fontSize: 12, lineHeight: 18, marginTop: 9 },
  listRow: {
    flexDirection: 'row',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#E4EFFB',
    paddingVertical: 11,
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  itemDetails: { flex: 1, minWidth: 120 },
  ingredientName: { color: '#24352B', fontWeight: '700' },
  checkedText: { textDecorationLine: 'line-through', color: '#78847B' },
  quantity: { color: '#1D4ED8', fontWeight: '800' },
  checkbox: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#8B9A8D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { borderColor: '#1D4ED8', backgroundColor: '#1D4ED8' },
  checkboxText: { color: '#FFFFFF', fontWeight: '800' },
  itemActions: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  itemAction: { color: '#1D4ED8', fontWeight: '700', fontSize: 13 },
  cancelAction: { color: '#A44840', fontWeight: '700', fontSize: 13 },
  editFields: { flex: 1, minWidth: 200, gap: 8 },
  editQuantityRow: { flexDirection: 'row', gap: 8 },
  itemInput: {
    minHeight: 42,
    flex: 1,
    borderWidth: 1,
    borderColor: '#D8E6FA',
    borderRadius: 9,
    paddingHorizontal: 10,
    color: '#24352B',
    backgroundColor: '#FFFFFF',
  },
  quantityInput: { flex: 1, minWidth: 70 },
  unitInput: { flex: 2, minWidth: 90 },
  addTitle: {
    color: '#24352B',
    fontSize: 15,
    fontWeight: '800',
    marginTop: 16,
    marginBottom: 8,
  },
  addButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#D8E6FA',
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
  },
  button: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1D4ED8',
    borderRadius: 11,
    padding: 12,
    marginTop: 16,
  },
  buttonText: { color: '#FFFFFF', fontWeight: '800' },
  secondaryButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#D8E6FA',
    borderRadius: 11,
    padding: 12,
  },
  secondaryButtonText: { color: '#1D4ED8', fontWeight: '700' },
  shareCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#D8E6FA',
    padding: 16,
    marginTop: 16,
    gap: 8,
  },
  shareTitle: {
    color: '#1D4ED8',
    fontSize: 16,
    fontWeight: '800',
  },
  shareHint: {
    color: '#78847B',
    fontSize: 12,
    lineHeight: 18,
  },
  shareNotice: {
    color: '#0F766E',
    fontSize: 12,
    fontWeight: '700',
  },
  shareButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  shareButton: {
    backgroundColor: '#EEF5FE',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#D8E6FA',
  },
  shareButtonPrimary: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  shareButtonText: {
    color: '#1D4ED8',
    fontSize: 13,
    fontWeight: '800',
  },
  shareButtonPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
