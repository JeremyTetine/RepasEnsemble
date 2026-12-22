import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useCurrentMember } from '@/contexts/UserContext';
import { parseOptionalMinutes, parseRecipeIngredients } from '@/lib/recipe-input';
import { getParisWeek, isSurveyPeriodClosed } from '@/lib/week';
import { MEALS } from '@/lib/meals';
import { supabase } from '@/lib/supabase';
import { SURVEY_DAYS } from '@/lib/survey-slots';

type RecipeCategory =
  | 'starter'
  | 'main'
  | 'dessert'
  | 'breakfast'
  | 'side'
  | 'other';

type RecipeRow = {
  id: string;
  name: string;
  description: string | null;
  photo_url: string | null;
  category: RecipeCategory;
  base_servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  steps: string | null;
  source: string | null;
  notes: string | null;
  verified: boolean;
  kcal_per_portion: number | null;
  nutrition_tags: string[];
  created_by: string | null;
};

type IngredientRow = {
  recipe_id: string;
  name: string;
  quantity: number;
  unit: string;
};

type AssignmentRow = {
  day_index: number;
  meal_id: string;
  recipe_id: string;
};

type Recipe = RecipeRow & { ingredients: IngredientRow[] };

type StockRow = {
  name: string;
  quantity: number;
};

function normalizeName(value: string) {
  return value
    .toLocaleLowerCase('fr-FR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .trim();
}
const DAYS = SURVEY_DAYS;
const RECIPE_CATEGORIES: { id: RecipeCategory; label: string }[] = [
  { id: 'starter', label: 'Entrée' },
  { id: 'main', label: 'Plat' },
  { id: 'dessert', label: 'Dessert' },
  { id: 'breakfast', label: 'Petit-déjeuner' },
  { id: 'side', label: 'Accompagnement' },
  { id: 'other', label: 'Autre' },
];

function formatIngredients(ingredients: IngredientRow[]) {
  return ingredients
    .map(ingredient =>
      `${ingredient.name} | ${ingredient.quantity} | ${ingredient.unit}`
    )
    .join('\n');
}

const NUTRITION_TAGS: { id: string; label: string }[] = [
  { id: 'legumes', label: '🥦 Légumes' },
  { id: 'proteine', label: '💪 Protéine' },
  { id: 'feculent', label: '🍞 Féculent' },
  { id: 'poisson', label: '🐟 Poisson' },
  { id: 'viande', label: '🥩 Viande' },
  { id: 'vegetarien', label: '🌱 Végétarien' },
  { id: 'dessert', label: '🍰 Dessert' },
];

function formatEnergy(kcal: number) {
  return kcal + ' kcal · ' + Math.round((kcal * 4.184) / 10) * 10 + ' kJ';
}

function getNutritionTagLabel(tag: string) {
  return NUTRITION_TAGS.find(item => item.id === tag)?.label || tag;
}

function getCategoryLabel(category: RecipeCategory) {
  return RECIPE_CATEGORIES.find(item => item.id === category)?.label || 'Autre';
}

function getCategoryEmoji(category: RecipeCategory) {
  return category === 'starter' ? '🥗' : category === 'main' ? '🍽️' : category === 'dessert' ? '🍰' : category === 'breakfast' ? '🥐' : category === 'side' ? '🥔' : '📖';
}

export default function RecipesScreen() {
  const { currentMember, authUserId } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const isAdmin = currentMember?.role === 'admin';
  const [now, setNow] = useState(() => new Date());
  const week = getParisWeek(now);
  const weekStart = week.startKey;
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [category, setCategory] = useState<RecipeCategory>('other');
  const [servings, setServings] = useState('4');
  const [prepMinutes, setPrepMinutes] = useState('');
  const [cookMinutes, setCookMinutes] = useState('');
  const [steps, setSteps] = useState('');
  const [source, setSource] = useState('');
  const [notes, setNotes] = useState('');
  const [ingredientsText, setIngredientsText] = useState('');
  const [verified, setVerified] = useState(false);
  const [kcalPerPortion, setKcalPerPortion] = useState('');
  const [nutritionTags, setNutritionTags] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<RecipeCategory | 'all'>('all');
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [stockItems, setStockItems] = useState<StockRow[]>([]);
  const responsesClosed = isSurveyPeriodClosed(weekStart, now);

  const visibleRecipes = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fr-FR');
    return recipes
      .filter(recipe => categoryFilter === 'all' || recipe.category === categoryFilter)
      .filter(recipe => recipe.name.toLocaleLowerCase('fr-FR').includes(query))
      .sort((left, right) => left.name.localeCompare(right.name, 'fr-FR'));
  }, [categoryFilter, recipes, search]);

  const stockSuggestions = useMemo(() => {
    const available = new Map<string, number>();
    for (const item of stockItems) {
      const key = normalizeName(item.name);
      available.set(key, (available.get(key) || 0) + item.quantity);
    }
    return recipes
      .filter(recipe => recipe.ingredients.length > 0)
      .map(recipe => {
        const missing = recipe.ingredients.filter(
          ingredient => (available.get(normalizeName(ingredient.name)) || 0) <= 0
        );
        return { recipe, missing };
      })
      .filter(entry => entry.missing.length <= 2)
      .sort((left, right) => left.missing.length - right.missing.length || left.recipe.name.localeCompare(right.recipe.name, 'fr-FR'));
  }, [recipes, stockItems]);
  const load = useCallback(async () => {
    if (!familyId) return;
    try {
      const [recipesResult, ingredientsResult, assignmentsResult, stockResult] =
        await Promise.all([
          supabase
            .from('family_recipes')
            .select(
              'id, name, description, photo_url, category, base_servings, prep_minutes, cook_minutes, steps, source, notes, verified, kcal_per_portion, nutrition_tags, created_by'
            )
            .eq('family_id', familyId)
            .order('name'),
          supabase
            .from('recipe_ingredients')
            .select('recipe_id, name, quantity, unit')
            .eq('family_id', familyId)
            .order('position'),
          supabase
            .from('weekly_meal_recipes')
            .select('day_index, meal_id, recipe_id')
            .eq('family_id', familyId)
            .eq('week_start', weekStart),
          supabase
            .from('family_stock_items')
            .select('name, quantity')
            .eq('family_id', familyId),
        ]);

      const queryError =
        recipesResult.error ||
        ingredientsResult.error ||
        assignmentsResult.error;
      if (queryError) throw queryError;

      setError(null);
      setMigrationMissing(false);
      const ingredients = (ingredientsResult.data || []) as IngredientRow[];
      setRecipes(
        ((recipesResult.data || []) as RecipeRow[]).map(recipe => ({
          ...recipe,
          description: recipe.description || null,
          photo_url: recipe.photo_url || null,
          category: recipe.category || 'other',
          prep_minutes: recipe.prep_minutes ?? null,
          cook_minutes: recipe.cook_minutes ?? null,
          steps: recipe.steps || null,
          source: recipe.source || null,
          kcal_per_portion: recipe.kcal_per_portion ?? null,
          nutrition_tags: recipe.nutrition_tags || [],
          created_by: recipe.created_by || null,
          ingredients: ingredients.filter(
            ingredient => ingredient.recipe_id === recipe.id
          ),
        }))
      );
      setStockItems(((stockResult.data || []) as StockRow[]).map(item => ({ name: item.name, quantity: Number(item.quantity) })));
      setAssignments(
        Object.fromEntries(
          ((assignmentsResult.data || []) as AssignmentRow[]).map(
            assignment => [
              `${assignment.day_index}-${assignment.meal_id}`,
              assignment.recipe_id,
            ]
          )
        )
      );
    } catch (loadError) {
      const queryError = loadError as { code?: string; message?: string };
      if (
        queryError.code === 'PGRST205' ||
        queryError.code === 'PGRST202' ||
        queryError.code === 'PGRST204' ||
        queryError.code === '42703' ||
        queryError.code === '42P01'
      ) {
        setMigrationMissing(true);
      } else {
        setError(queryError.message || 'Impossible de charger les recettes.');
      }
    } finally {
      setLoading(false);
    }
  }, [
    familyId,
    setAssignments,
    setError,
    setMigrationMissing,
    setRecipes,
    setStockItems,
    weekStart,
  ]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  function resetForm() {
    setEditingId(null);
    setName('');
    setDescription('');
    setPhotoUrl('');
    setCategory('other');
    setServings('4');
    setPrepMinutes('');
    setCookMinutes('');
    setSteps('');
    setSource('');
    setNotes('');
    setIngredientsText('');
    setVerified(false);
    setKcalPerPortion('');
    setNutritionTags([]);
  }

  function editRecipe(recipe: Recipe) {
    setEditingId(recipe.id);
    setName(recipe.name);
    setDescription(recipe.description || '');
    setPhotoUrl(recipe.photo_url || '');
    setCategory(recipe.category);
    setServings(String(recipe.base_servings));
    setPrepMinutes(
      recipe.prep_minutes === null ? '' : String(recipe.prep_minutes)
    );
    setCookMinutes(
      recipe.cook_minutes === null ? '' : String(recipe.cook_minutes)
    );
    setSteps(recipe.steps || '');
    setSource(recipe.source || '');
    setNotes(recipe.notes || '');
    setIngredientsText(formatIngredients(recipe.ingredients));
    setVerified(recipe.verified);
    setKcalPerPortion(recipe.kcal_per_portion === null ? '' : String(recipe.kcal_per_portion));
    setNutritionTags(recipe.nutrition_tags || []);
  }

  async function saveRecipe() {
    if (!familyId) return;
    const baseServings = Number(servings);
    if (!name.trim() || !Number.isInteger(baseServings) || baseServings <= 0) {
      Alert.alert(
        'Informations invalides',
        'Indique un nom de recette et un nombre de portions entier supérieur à zéro.'
      );
      return;
    }

    const trimmedPhotoUrl = photoUrl.trim();
    if (trimmedPhotoUrl && !/^https:\/\/\S+$/i.test(trimmedPhotoUrl)) {
      Alert.alert(
        'Lien de photo invalide',
        'Utilise une adresse HTTPS complète pour la photo.'
      );
      return;
    }

    let ingredients;
    let prepTime: number | null;
    let cookTime: number | null;
    try {
      ingredients = parseRecipeIngredients(ingredientsText);
      prepTime = parseOptionalMinutes(prepMinutes, 'Le temps de préparation');
      cookTime = parseOptionalMinutes(cookMinutes, 'Le temps de cuisson');
      if (verified && ingredients.length === 0) {
        throw new Error('Une recette vérifiée doit avoir au moins un ingrédient.');
      }
    } catch (parseError) {
      Alert.alert(
        'Ingrédients à vérifier',
        parseError instanceof Error
          ? parseError.message
          : 'Le format des ingrédients est invalide.'
      );
      return;
    }

const kcalValue = kcalPerPortion.trim() === '' ? null : Number(kcalPerPortion);
    if (kcalValue !== null && (!Number.isInteger(kcalValue) || kcalValue <= 0 || kcalValue > 5000)) {
      Alert.alert('Énergie à vérifier', 'Indique les kcal par portion en nombre entier entre 1 et 5000, ou laisse le champ vide.');
      return;
    }
    setSaving(true);
    try {
      const { error: saveError } = await supabase.rpc('save_family_recipe', {
        p_family_id: familyId,
        p_recipe_id: editingId,
        p_name: name.trim(),
        p_base_servings: baseServings,
        p_description: description.trim() || null,
        p_photo_url: trimmedPhotoUrl || null,
        p_category: category,
        p_prep_minutes: prepTime,
        p_cook_minutes: cookTime,
        p_steps: steps.trim() || null,
        p_source: source.trim() || null,
        p_notes: notes.trim() || null,
        p_verified: isAdmin && verified,
        p_kcal_per_portion: kcalValue,
        p_nutrition_tags: nutritionTags,
        p_ingredients: ingredients,
      });
      if (saveError) throw saveError;

      resetForm();
      await load();
    } catch (saveError) {
      const queryError = saveError as { message?: string };
      Alert.alert(
        'Enregistrement impossible',
        queryError.message || 'La recette n’a pas pu être enregistrée.'
      );
    } finally {
      setSaving(false);
    }
  }

  function confirmDeleteRecipe(recipe: Recipe) {
    if (!isAdmin) return;
    Alert.alert(
      'Supprimer cette recette ?',
      'Cette suppression est définitive pour la famille.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => void deleteRecipe(recipe),
        },
      ]
    );
  }

  async function deleteRecipe(recipe: Recipe) {
    if (!familyId || !isAdmin) return;
    setSaving(true);
    try {
      const { error: deleteError } = await supabase
        .from('family_recipes')
        .delete()
        .eq('family_id', familyId)
        .eq('id', recipe.id);
      if (deleteError) {
        if (deleteError.code === '23503') {
          throw new Error(
            'Cette recette est encore affectée à un repas. Retire-la du planning avant de la supprimer.'
          );
        }
        throw deleteError;
      }

      if (selectedRecipe?.id === recipe.id) setSelectedRecipe(null);
      await load();
    } catch (deleteError) {
      const queryError = deleteError as { message?: string };
      Alert.alert(
        'Suppression impossible',
        queryError.message || 'La recette n’a pas pu être supprimée.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function assignRecipe(dayIndex: number, mealId: string, recipeId: string) {
    if (!familyId || !isAdmin) return;
    if (isSurveyPeriodClosed(weekStart, new Date())) {
      Alert.alert(
        'Menus verrouillés',
        `Les recettes de cette période ne peuvent plus être affectées après le jeudi ${week.endKey} à 14 h (Europe/Paris).`
      );
      return;
    }
    const key = `${dayIndex}-${mealId}`;
    setSaving(true);
    try {
      const { error: saveError } = await supabase
        .from('weekly_meal_recipes')
        .upsert(
          {
            family_id: familyId,
            week_start: weekStart,
            day_index: dayIndex,
            meal_id: mealId,
            recipe_id: recipeId,
          },
          { onConflict: 'family_id,week_start,day_index,meal_id' }
        );
      if (saveError) throw saveError;
      setAssignments(previous => ({ ...previous, [key]: recipeId }));
    } catch (saveError) {
      const queryError = saveError as { message?: string };
      Alert.alert(
        'Affectation impossible',
        queryError.message || 'La recette n’a pas pu être affectée à ce repas.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function clearAssignment(dayIndex: number, mealId: string) {
    if (!familyId || !isAdmin) return;
    if (isSurveyPeriodClosed(weekStart, new Date())) {
      Alert.alert(
        'Menus verrouillés',
        `Les recettes de cette période ne peuvent plus être modifiées après le jeudi ${week.endKey} à 14 h (Europe/Paris).`
      );
      return;
    }
    const key = `${dayIndex}-${mealId}`;
    setSaving(true);
    try {
      const { error: deleteError } = await supabase
        .from('weekly_meal_recipes')
        .delete()
        .eq('family_id', familyId)
        .eq('week_start', weekStart)
        .eq('day_index', dayIndex)
        .eq('meal_id', mealId);
      if (deleteError) throw deleteError;
      setAssignments(previous => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
    } catch (deleteError) {
      const queryError = deleteError as { message?: string };
      Alert.alert(
        'Suppression impossible',
        queryError.message || 'La recette n’a pas pu être retirée de ce repas.'
      );
    } finally {
      setSaving(false);
    }
  }

  function canEditRecipe(recipe: Recipe) {
    return isAdmin || (recipe.created_by === authUserId && !recipe.verified);
  }

  if (!familyId) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Aucune famille associée</Text>
      </View>
    );
  }

  return (
    <>
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.push('/')} style={styles.back}>
        <Text style={styles.backText}>‹ Retour au planning</Text>
      </Pressable>
      <Text style={styles.title}>Recettes familiales</Text>
      <Text style={styles.subtitle}>
        Semaine du {weekStart}. Les recettes proposées ne seront pas comptées
        dans les courses avant validation.
      </Text>

      <Pressable
        onPress={() => router.push('/shopping-list')}
        style={styles.secondaryButton}
      >
        <Text style={styles.secondaryButtonText}>Voir la liste de courses</Text>
      </Pressable>

      {loading ? (
        <ActivityIndicator size="large" color="#BE123C" />
      ) : migrationMissing ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Fonction indisponible</Text>
          <Text style={styles.message}>
            Le schéma local des recettes n’est pas encore présent dans Supabase. Vérifie et applique la migration préparée avant d’utiliser cette page.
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
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {editingId
                ? isAdmin
                  ? 'Modifier une recette'
                  : 'Modifier votre proposition'
                : isAdmin
                  ? 'Ajouter une recette'
                  : 'Proposer une recette'}
            </Text>
            <Text style={styles.label}>Nom du plat</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Ex. : Lasagnes"
              maxLength={120}
            />
            <Text style={styles.label}>Description</Text>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={description}
              onChangeText={setDescription}
              placeholder="Quelques mots sur le plat (facultatif)"
              multiline
              textAlignVertical="top"
              maxLength={1000}
            />
            <Text style={styles.label}>Lien HTTPS vers une photo (facultatif)</Text>
            <TextInput
              style={styles.input}
              value={photoUrl}
              onChangeText={setPhotoUrl}
              placeholder="https://..."
              autoCapitalize="none"
              keyboardType="url"
            />
            <Text style={styles.label}>Catégorie</Text>
            <View style={styles.recipeChoices}>
              {RECIPE_CATEGORIES.map(item => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: category === item.id }}
                  onPress={() => setCategory(item.id)}
                  style={[
                    styles.choice,
                    category === item.id && styles.choiceSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceText,
                      category === item.id && styles.choiceSelectedText,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Portions de référence</Text>
            <TextInput
              style={styles.input}
              value={servings}
              onChangeText={setServings}
              keyboardType="number-pad"
              placeholder="4"
            />
            <View style={styles.timeRow}>
              <View style={styles.timeInputGroup}>
                <Text style={styles.label}>Préparation (min)</Text>
                <TextInput
                  style={styles.input}
                  value={prepMinutes}
                  onChangeText={setPrepMinutes}
                  keyboardType="number-pad"
                  placeholder="Facultatif"
                />
              </View>
              <View style={styles.timeInputGroup}>
                <Text style={styles.label}>Cuisson (min)</Text>
                <TextInput
                  style={styles.input}
                  value={cookMinutes}
                  onChangeText={setCookMinutes}
                  keyboardType="number-pad"
                  placeholder="Facultatif"
                />
              </View>
            </View>
<Text style={styles.label}>Énergie par portion (kcal, facultatif)</Text>
            <TextInput
              style={styles.input}
              value={kcalPerPortion}
              onChangeText={setKcalPerPortion}
              keyboardType="number-pad"
              placeholder="Ex. : 650"
            />
            <Text style={styles.hint}>
              {kcalPerPortion.trim() !== '' && Number.isInteger(Number(kcalPerPortion)) && Number(kcalPerPortion) > 0
                ? 'Soit ' + formatEnergy(Number(kcalPerPortion)) + ' par portion.'
                : 'Sert à l’équilibre des menus. La conversion en kJ est automatique.'}
            </Text>
            <Text style={styles.label}>Étiquettes d’équilibre</Text>
            <View style={styles.recipeChoices}>
              {NUTRITION_TAGS.map(item => {
                const selected = nutritionTags.includes(item.id);
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() =>
                      setNutritionTags(previous =>
                        selected
                          ? previous.filter(tag => tag !== item.id)
                          : [...previous, item.id]
                      )
                    }
                    style={[styles.choice, selected && styles.choiceSelected]}
                  >
                    <Text style={[styles.choiceText, selected && styles.choiceSelectedText]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.label}>Ingrédients</Text>
            <Text style={styles.hint}>
              Une ligne par ingrédient : nom | quantité | unité (ex. Farine | 400 | g)
            </Text>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={ingredientsText}
              onChangeText={setIngredientsText}
              multiline
              textAlignVertical="top"
              placeholder={'Farine | 400 | g\nŒufs | 2 | pièces'}
            />
            <Text style={styles.label}>Étapes de préparation</Text>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={steps}
              onChangeText={setSteps}
              multiline
              textAlignVertical="top"
              placeholder="Décris les étapes, une par ligne."
              maxLength={5000}
            />
            <Text style={styles.label}>Source (facultative)</Text>
            <TextInput
              style={styles.input}
              value={source}
              onChangeText={setSource}
              placeholder="Livre, site, transmission familiale…"
              maxLength={500}
            />
            <Text style={styles.label}>Conseils ou commentaires</Text>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={notes}
              onChangeText={setNotes}
              placeholder="Astuce, variante, remarque sur les ingrédients…"
              multiline
              textAlignVertical="top"
              maxLength={1000}
            />
            {isAdmin ? (
              <>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: verified }}
                  onPress={() => setVerified(value => !value)}
                  style={styles.checkRow}
                >
                  <Text style={styles.checkbox}>{verified ? '✓' : '○'}</Text>
                  <Text style={styles.message}>
                    Recette vérifiée par l’administrateur
                  </Text>
                </Pressable>
                <Text style={styles.hint}>
                  Vérifie les ingrédients et quantités avant d’inclure la recette
                  dans les courses.
                </Text>
              </>
            ) : (
              <Text style={styles.hint}>
                Ta proposition sera visible par la famille, mais devra être
                vérifiée par l’administrateur avant d’être comptée dans les courses.
              </Text>
            )}
            <View style={styles.buttonRow}>
              <Pressable
                onPress={() => void saveRecipe()}
                disabled={saving}
                style={[styles.button, saving && styles.disabled]}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.buttonText}>Enregistrer la recette</Text>
                )}
              </Pressable>
              {editingId ? (
                <Pressable onPress={resetForm} style={styles.cancelButton}>
                  <Text style={styles.cancelText}>Annuler</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <Text style={styles.sectionTitle}>Avec ce qu’on a à la maison</Text>
          <Text style={styles.hint}>
            Recettes faisables avec le stock du frigo, du cellier et du congélateur, ou auxquelles il manque au plus deux ingrédients.
          </Text>
          {stockItems.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.message}>
                Le stock est vide pour le moment. Ajoute tes ingredients ci-dessous et les idées apparaîtront ici.
              </Text>
            </View>
          ) : stockSuggestions.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.message}>
                Aucune recette du carnet n’est proche avec le stock actuel.
              </Text>
            </View>
          ) : (
            stockSuggestions.map(({ recipe, missing }) => (
              <View key={`stock-${recipe.id}`} style={styles.card}>
                <View style={styles.recipeHeading}>
                  <Text style={styles.cardTitle}>{recipe.name}</Text>
                  <Text style={[styles.badge, missing.length === 0 ? styles.verified : styles.unverified]}>
                    {missing.length === 0 ? 'Faisable maintenant' : `Manque ${missing.length} ingrédient${missing.length > 1 ? 's' : ''}`}
                  </Text>
                </View>
                <Text style={styles.message}>
                  {missing.length === 0
                    ? 'Tous les ingrédients sont dans le stock.'
                    : `Il manque : ${missing.map(ingredient => ingredient.name).join(', ')}.`}
                </Text>
                <View style={styles.buttonRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSelectedRecipe(recipe)}
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>Détails</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
          <Pressable onPress={() => router.push('/stock')} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Gérer le stock</Text>
          </Pressable>
          <Text style={styles.sectionTitle}>Carnet de recettes</Text>
          <Text style={styles.hint}>{recipes.length} recette{recipes.length > 1 ? 's' : ''} · clique sur une recette pour voir ses détails</Text>
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Rechercher par nom"
            accessibilityLabel="Rechercher une recette par nom"
          />
          <View style={styles.filterRow}>
            {[{ id: 'all' as const, label: 'Toutes' }, ...RECIPE_CATEGORIES].map(
              item => {
                const selected = categoryFilter === item.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setCategoryFilter(item.id)}
                    style={[
                      styles.filterChip,
                      selected && styles.filterChipSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        selected && styles.filterChipTextSelected,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              }
            )}
          </View>
{search.trim().toLocaleLowerCase('fr-FR') === 'surprise' && recipes.length > 0 ? (
            <View style={styles.surpriseCard}>
              <Text style={styles.surpriseTitle}>👨‍🍳 Recette du chef, chut…</Text>
              <Text style={styles.surpriseText}>
                Tu as trouvé le mot secret ! Le chef te propose :{' '}
                {recipes[new Date().getDate() % recipes.length].name}. À vos
                fourneaux !
              </Text>
            </View>
          ) : null}
          {recipes.length === 0 ? (
            <Text style={styles.message}>Aucune recette dans le carnet pour le moment.</Text>
          ) : visibleRecipes.length === 0 ? (
            <Text style={styles.message}>Aucune recette ne correspond à la recherche.</Text>
          ) : (
RECIPE_CATEGORIES.map(categorie => {
              const listeCategorie = visibleRecipes.filter(recipe => recipe.category === categorie.id);
              if (listeCategorie.length === 0) return null;
              return (
                <View key={categorie.id}>
                  <Text style={styles.recipeSectionTitle}>{getCategoryEmoji(categorie.id)} {categorie.label} · {listeCategorie.length}</Text>
                  {listeCategorie.map(recipe => (
                    <View key={recipe.id} style={styles.recipeRow}>
                      <Text style={styles.recipeEmoji}>{getCategoryEmoji(recipe.category)}</Text>
                      <Pressable accessibilityRole='button' onPress={() => setSelectedRecipe(recipe)} style={styles.recipeRowMain}>
                        <Text style={styles.recipeRowTitle}>{recipe.name}{recipe.verified ? ' ✓' : ''}</Text>
                        <Text style={styles.recipeRowMeta}>
                          {recipe.base_servings} portions
                          {recipe.kcal_per_portion !== null ? ' · ⚖️ ' + formatEnergy(recipe.kcal_per_portion) : ''}
                          {recipe.prep_minutes !== null || recipe.cook_minutes !== null ? ' · ⏱️ ' + ((recipe.prep_minutes || 0) + (recipe.cook_minutes || 0)) + ' min' : ''}
                          {recipe.nutrition_tags.length > 0 ? ' · ' + recipe.nutrition_tags.map(getNutritionTagLabel).join(' · ') : ''}
                        </Text>
                      </Pressable>
                      {canEditRecipe(recipe) ? (
                        <Pressable accessibilityRole='button' accessibilityLabel={'Modifier ' + recipe.name} onPress={() => editRecipe(recipe)} style={styles.recipeRowAction}>
                          <Text style={styles.recipeRowActionText}>✏️</Text>
                        </Pressable>
                      ) : null}
                      {isAdmin ? (
                        <Pressable accessibilityRole='button' accessibilityLabel={'Supprimer ' + recipe.name} onPress={() => confirmDeleteRecipe(recipe)} style={styles.recipeRowAction}>
                          <Text style={styles.recipeRowActionText}>🗑️</Text>
                        </Pressable>
                      ) : null}
                      <Text style={styles.recipeChevron}>›</Text>
                    </View>
                  ))}
                </View>
              );
            })
          )}

          {isAdmin ? (
            <>
              <Text style={styles.sectionTitle}>Recette par repas</Text>
              <Text style={styles.hint}>
                Les portions de courses sont calculées selon les présences et
                invités. Seules les recettes vérifiées sont comptées.
              </Text>
              {responsesClosed ? (
            <Text style={styles.hint}>
              Les affectations de cette période sont verrouillées depuis jeudi {week.endKey} à 14 h (Europe/Paris).
            </Text>
              ) : null}
              {DAYS.map((day, dayIndex) => (
            <View key={`${day}-${dayIndex}`} style={styles.card}>
              <Text style={styles.cardTitle}>{day}</Text>
              {MEALS.map(meal => {
                const key = `${dayIndex}-${meal.id}`;
                const selectedRecipeId = assignments[key];
                const selectedRecipe = recipes.find(
                  recipe => recipe.id === selectedRecipeId
                );
                return (
                  <View key={meal.id} style={styles.assignment}>
                    <Text style={styles.label}>{meal.label}</Text>
                    <Text style={styles.message}>
                      {selectedRecipe
                        ? selectedRecipe.name
                        : 'Aucune recette affectée'}
                    </Text>
                    <View style={styles.recipeChoices}>
                      {recipes.map(recipe => (
                        <Pressable
                          key={recipe.id}
                          onPress={() =>
                            void assignRecipe(dayIndex, meal.id, recipe.id)
                          }
                          disabled={saving || responsesClosed}
                          style={[
                            styles.choice,
                            selectedRecipeId === recipe.id && styles.choiceSelected,
                            responsesClosed && styles.disabled,
                          ]}
                        >
                          <Text
                            style={[
                              styles.choiceText,
                              selectedRecipeId === recipe.id &&
                                styles.choiceSelectedText,
                            ]}
                          >
                            {recipe.name}
                            {recipe.verified ? '' : ' · à vérifier'}
                          </Text>
                        </Pressable>
                      ))}
                      {selectedRecipeId ? (
                        <Pressable
                          onPress={() =>
                            void clearAssignment(dayIndex, meal.id)
                          }
                          disabled={saving || responsesClosed}
                          style={[styles.choice, responsesClosed && styles.disabled]}
                        >
                          <Text style={styles.choiceText}>Retirer</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          ))}
            </>
          ) : null}
        </>
      )}
    </ScrollView>
    <Modal
      visible={selectedRecipe !== null}
      transparent
      animationType="slide"
      onRequestClose={() => setSelectedRecipe(null)}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.cardTitle}>Détails de la recette</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fermer les détails"
              onPress={() => setSelectedRecipe(null)}
              style={styles.closeButton}
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>
          {selectedRecipe ? (
            <ScrollView contentContainerStyle={styles.detailsContent}>
              {selectedRecipe.photo_url ? (
                <Image
                  source={{ uri: selectedRecipe.photo_url }}
                  style={styles.detailsPhoto}
                  contentFit="cover"
                />
              ) : null}
              <Text style={styles.detailsTitle}>{selectedRecipe.name}</Text>
              <Text style={styles.categoryLabel}>
                {getCategoryLabel(selectedRecipe.category)}
                {' · '}
                {selectedRecipe.verified ? 'Vérifiée' : 'Proposition à vérifier'}
              </Text>
              <Text style={styles.message}>
                {selectedRecipe.base_servings} portions
                {selectedRecipe.prep_minutes !== null
                  ? ` · Préparation ${selectedRecipe.prep_minutes} min`
                  : ''}
                {selectedRecipe.cook_minutes !== null
                  ? ` · Cuisson ${selectedRecipe.cook_minutes} min`
                  : ''}
              </Text>
{selectedRecipe.kcal_per_portion !== null || selectedRecipe.nutrition_tags.length > 0 ? (
                <Text style={styles.message}>
                  {selectedRecipe.kcal_per_portion !== null
                    ? '⚖️ ' + formatEnergy(selectedRecipe.kcal_per_portion) + ' par portion'
                    : ''}
                  {selectedRecipe.kcal_per_portion !== null && selectedRecipe.nutrition_tags.length > 0 ? ' · ' : ''}
                  {selectedRecipe.nutrition_tags.map(getNutritionTagLabel).join(' · ')}
                </Text>
              ) : null}
              {selectedRecipe.description ? (
                <Text style={styles.detailsText}>
                  {selectedRecipe.description}
                </Text>
              ) : null}
              <Text style={styles.detailsSection}>Ingrédients</Text>
              {selectedRecipe.ingredients.length ? (
                selectedRecipe.ingredients.map((ingredient, index) => (
                  <Text
                    key={`${selectedRecipe.id}-detail-${index}`}
                    style={styles.detailsText}
                  >
                    {ingredient.name} · {ingredient.quantity} {ingredient.unit}
                  </Text>
                ))
              ) : (
                <Text style={styles.detailsText}>Aucun ingrédient renseigné.</Text>
              )}
              {selectedRecipe.steps ? (
                <>
                  <Text style={styles.detailsSection}>Préparation</Text>
                  <Text style={styles.detailsText}>{selectedRecipe.steps}</Text>
                </>
              ) : null}
              {selectedRecipe.source ? (
                <Text style={styles.detailsText}>
                  Source : {selectedRecipe.source}
                </Text>
              ) : null}
              {selectedRecipe.notes ? (
                <Text style={styles.detailsText}>
                  Conseils : {selectedRecipe.notes}
                </Text>
              ) : null}
            </ScrollView>
          ) : null}
        </View>
      </View>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  surpriseCard: { backgroundColor: '#FFF3E4', borderColor: '#C47F2A', borderWidth: 2, borderStyle: 'dashed', borderRadius: 16, padding: 16, marginBottom: 14 },
  surpriseTitle: { color: '#9A5F16', fontSize: 17, fontWeight: '800', marginBottom: 6 },
  surpriseText: { color: '#5C4632', fontSize: 14, lineHeight: 20 },
  container: { flex: 1, backgroundColor: '#FDF1F5' },
  content: { padding: 20, paddingTop: 96, paddingBottom: 48 },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#FDF1F5',
  },
  back: { alignSelf: 'flex-start', marginBottom: 14 },
  backText: { color: '#BE123C', fontWeight: '700' },
  title: { color: '#24352B', fontSize: 27, fontWeight: '800' },
  subtitle: { color: '#78847B', lineHeight: 20, marginTop: 8, marginBottom: 16 },
  sectionTitle: {
    color: '#24352B',
    fontSize: 20,
    fontWeight: '800',
    marginTop: 20,
    marginBottom: 10,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F6E6EC',
    padding: 16,
    marginTop: 12,
  },
  cardTitle: { color: '#24352B', fontSize: 17, fontWeight: '800' },
  label: { color: '#6E4454', fontSize: 13, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDE5DC',
    borderRadius: 10,
    padding: 11,
    color: '#24352B',
  },
  multiline: { minHeight: 110 },
  timeRow: { flexDirection: 'row', gap: 10 },
  timeInputGroup: { flex: 1 },
  searchInput: {
    minHeight: 48,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDE5DC',
    borderRadius: 12,
    paddingHorizontal: 13,
    color: '#24352B',
    marginTop: 6,
  },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
  filterChip: {
    minHeight: 38,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F8D9E4',
    borderRadius: 20,
    paddingHorizontal: 12,
  },
  filterChipSelected: { backgroundColor: '#BE123C', borderColor: '#BE123C' },
  filterChipText: { color: '#6E4454', fontSize: 12, fontWeight: '700' },
  filterChipTextSelected: { color: '#FFFFFF' },
  hint: { color: '#78847B', fontSize: 12, lineHeight: 18, marginTop: 6 },
  message: { color: '#6E4454', lineHeight: 20, marginTop: 8 },
  error: { color: '#D64541', fontWeight: '700' },
  button: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#BE123C',
    borderRadius: 11,
    paddingHorizontal: 15,
    paddingVertical: 11,
    marginTop: 14,
  },
  buttonText: { color: '#FFFFFF', fontWeight: '800' },
  secondaryButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#F8D9E4',
    borderRadius: 11,
    padding: 12,
    marginTop: 4,
  },
  secondaryButtonText: { color: '#BE123C', fontWeight: '700' },
  disabled: { opacity: 0.6 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  checkbox: { color: '#BE123C', fontSize: 22, fontWeight: '800' },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  cancelButton: { padding: 12, marginTop: 14 },
  cancelText: { color: '#D64541', fontWeight: '700' },
recipeSectionTitle: { color: '#24507E', fontSize: 16, fontWeight: '800', marginTop: 18, marginBottom: 8 },
  recipeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#F6E6EC', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, marginTop: 8 },
  recipeEmoji: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F8D9E4', textAlign: 'center', lineHeight: 38, fontSize: 19, overflow: 'hidden' },
  recipeRowMain: { flex: 1 },
  recipeRowTitle: { color: '#24352B', fontSize: 15, fontWeight: '800' },
  recipeRowMeta: { color: '#78847B', fontSize: 12, marginTop: 2 },
  recipeRowAction: { padding: 6 },
  recipeRowActionText: { fontSize: 16 },
  recipeChevron: { color: '#3A7BD5', fontSize: 22, fontWeight: '800' },
  recipeHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  badge: { fontSize: 11, fontWeight: '800' },
  verified: { color: '#BE123C' },
  unverified: { color: '#C47F2A' },
  categoryLabel: { color: '#78847B', fontSize: 12, fontWeight: '700', marginTop: 5 },
  recipeThumbnail: {
    width: '100%',
    height: 150,
    borderRadius: 11,
    marginTop: 10,
    backgroundColor: '#F2F4F0',
  },
  deleteButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#F8EDEC',
    borderRadius: 11,
    padding: 12,
    marginTop: 4,
  },
  deleteButtonText: { color: '#A44840', fontWeight: '700' },
  assignment: { borderTopWidth: 1, borderTopColor: '#F6E6EC', marginTop: 10, paddingTop: 4 },
  recipeChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 9 },
  choice: {
    backgroundColor: '#F2F4F0',
    borderRadius: 18,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  choiceSelected: { backgroundColor: '#BE123C' },
  choiceText: { color: '#6E4454', fontSize: 12, fontWeight: '700' },
  choiceSelectedText: { color: '#FFFFFF' },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(24, 38, 29, 0.4)',
  },
  modalSheet: {
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F6E6EC',
  },
  closeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#78847B', fontSize: 26 },
  detailsContent: { padding: 20, paddingBottom: 36 },
  detailsPhoto: {
    width: '100%',
    height: 210,
    borderRadius: 14,
    backgroundColor: '#F2F4F0',
  },
  detailsTitle: { color: '#24352B', fontSize: 24, fontWeight: '800', marginTop: 14 },
  detailsSection: { color: '#24352B', fontSize: 16, fontWeight: '800', marginTop: 20, marginBottom: 6 },
  detailsText: { color: '#6E4454', fontSize: 14, lineHeight: 21, marginTop: 7 },
});
