import { useCurrentMember } from '@/contexts/UserContext';
import { supabase } from '@/lib/supabase';
import { useCallback, useEffect, useState } from 'react';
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

type Category = 'tetine' | 'doudou' | 'cours' | 'autre';
type Location = 'maison' | 'appartement';

type PersonalItem = {
  id: string;
  name: string;
  category: Category | null;
  location: Location | null;
  notes: string | null;
};

const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'tetine', label: 'Tétines' },
  { id: 'doudou', label: 'Doudous' },
  { id: 'cours', label: 'Cours du lycée' },
  { id: 'autre', label: 'Autre' },
];

const LOCATIONS: { id: Location; label: string }[] = [
  { id: 'maison', label: 'Maison' },
  { id: 'appartement', label: 'Appartement' },
];

function categoryLabel(category: Category | null) {
  return CATEGORIES.find((entry) => entry.id === category)?.label ?? 'Autre';
}

export default function AffairesScreen() {
  const { currentMember, authUserId } = useCurrentMember();
  const isAdmin = currentMember?.role === 'admin';

  const [items, setItems] = useState<PersonalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('tetine');
  const [location, setLocation] = useState<Location>('maison');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    if (!authUserId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('personal_items')
      .select('id, name, category, location, notes')
      .eq('owner_user_id', authUserId)
      .order('name');
    if (error) {
      setNotice('Impossible de charger tes affaires pour le moment.');
    } else {
      setItems((data ?? []) as PersonalItem[]);
    }
    setLoading(false);
  }, [authUserId]);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('personal_items')
        .select('id, name, category, location, notes')
        .eq('owner_user_id', authUserId ?? '')
        .order('name');
      if (cancelled) return;
      if (error) setNotice('Impossible de charger tes affaires pour le moment.');
      else setItems((data ?? []) as PersonalItem[]);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [isAdmin, authUserId]);

  const addItem = async () => {
    const cleanName = name.trim();
    if (!cleanName || !authUserId || adding) return;
    setAdding(true);
    setNotice(null);
    const { error } = await supabase.from('personal_items').insert({
      owner_user_id: authUserId,
      name: cleanName,
      category,
      location,
    });
    setAdding(false);
    if (error) {
      setNotice("L'ajout n'a pas fonctionné, réessaie.");
      return;
    }
    setName('');
    void load();
  };

  const moveItem = async (item: PersonalItem) => {
    const next: Location = item.location === 'maison' ? 'appartement' : 'maison';
    setItems((current) =>
      current.map((entry) =>
        entry.id === item.id ? { ...entry, location: next } : entry
      )
    );
    const { error } = await supabase
      .from('personal_items')
      .update({ location: next, updated_at: new Date().toISOString() })
      .eq('id', item.id);
    if (error) {
      setNotice('Le déplacement n’a pas été enregistré.');
      void load();
    }
  };

  const deleteItem = async (item: PersonalItem) => {
    setPendingDelete(null);
    const { error } = await supabase
      .from('personal_items')
      .delete()
      .eq('id', item.id);
    if (error) {
      setNotice('La suppression n’a pas fonctionné.');
      return;
    }
    setItems((current) => current.filter((entry) => entry.id !== item.id));
  };

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.content}>
          <Text style={styles.title}>Mes affaires</Text>
          <Text style={styles.subtitle}>
            Cet espace est réservé à l’administrateur.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
        <Text style={styles.title}>Mes affaires</Text>
        <Text style={styles.subtitle}>
          Tes tétines, tes doudous et tes affaires de cours, entre la maison
          et l’appartement. Rien que pour toi.
        </Text>

        {notice ? (
          <Text accessibilityRole="alert" style={styles.notice}>
            {notice}
          </Text>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Ajouter une affaire</Text>
          <View style={styles.pillRow}>
            {CATEGORIES.map((entry) => (
              <Pressable
                key={entry.id}
                onPress={() => setCategory(entry.id)}
                style={[
                  styles.pill,
                  category === entry.id && styles.pillActive,
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    category === entry.id && styles.pillTextActive,
                  ]}
                >
                  {entry.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.pillRow}>
            {LOCATIONS.map((entry) => (
              <Pressable
                key={entry.id}
                onPress={() => setLocation(entry.id)}
                style={[
                  styles.pill,
                  location === entry.id && styles.pillActive,
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    location === entry.id && styles.pillTextActive,
                  ]}
                >
                  {entry.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Nom, par exemple : tétine bleue"
            placeholderTextColor="#9AA79D"
            style={styles.input}
          />
          <Pressable
            onPress={addItem}
            disabled={adding || !name.trim()}
            style={[styles.button, (adding || !name.trim()) && styles.disabled]}
          >
            {adding ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>Ajouter</Text>
            )}
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color="#315B45" style={styles.loader} />
        ) : (
          LOCATIONS.map((place) => {
            const placeItems = items.filter(
              (item) => (item.location ?? 'maison') === place.id
            );
            return (
              <View key={place.id} style={styles.card}>
                <Text style={styles.sectionTitle}>
                  {place.label} · {placeItems.length}
                </Text>
                {placeItems.length === 0 ? (
                  <Text style={styles.empty}>Rien pour le moment.</Text>
                ) : (
                  placeItems.map((item) => (
                    <View key={item.id} style={styles.row}>
                      <View style={styles.rowText}>
                        <Text style={styles.itemName}>{item.name}</Text>
                        <Text style={styles.itemCategory}>
                          {categoryLabel(item.category)}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => void moveItem(item)}
                        style={styles.smallButton}
                      >
                        <Text style={styles.smallButtonText}>
                          {place.id === 'maison'
                            ? '→ Appartement'
                            : '→ Maison'}
                        </Text>
                      </Pressable>
                      {pendingDelete === item.id ? (
                        <Pressable
                          onPress={() => void deleteItem(item)}
                          style={styles.deleteButton}
                        >
                          <Text style={styles.deleteButtonText}>Confirmer</Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() => setPendingDelete(item.id)}
                          style={styles.smallButton}
                        >
                          <Text style={styles.smallButtonText}>Retirer</Text>
                        </Pressable>
                      )}
                    </View>
                  ))
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F5EF' },
  content: {
    padding: 20,
    paddingTop: 96,
    paddingBottom: 48,
    width: '100%',
    maxWidth: 860,
    alignSelf: 'center',
  },
  eyebrow: {
    color: '#7A8B7E',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: { color: '#263D32', fontSize: 28, fontWeight: '800', marginTop: 4 },
  subtitle: { color: '#5F6F63', marginTop: 6, marginBottom: 20, lineHeight: 21 },
  notice: { color: '#B45D54', marginBottom: 16, lineHeight: 20 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
  },
  sectionTitle: {
    color: '#263D32',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 12,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  pill: {
    borderWidth: 1,
    borderColor: '#CBD8CC',
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
    backgroundColor: '#F7F5EF',
  },
  pillActive: { backgroundColor: '#315B45', borderColor: '#315B45' },
  pillText: { color: '#315B45', fontWeight: '700' },
  pillTextActive: { color: '#FFFFFF' },
  input: {
    borderWidth: 1,
    borderColor: '#CBD8CC',
    borderRadius: 12,
    padding: 12,
    color: '#263D32',
    backgroundColor: '#FFFFFF',
    marginBottom: 12,
  },
  button: {
    backgroundColor: '#315B45',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
  },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  loader: { marginTop: 24 },
  empty: { color: '#7A8B7E' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#EEF1EA',
  },
  rowText: { flex: 1 },
  itemName: { color: '#263D32', fontWeight: '700', fontSize: 16 },
  itemCategory: { color: '#7A8B7E', marginTop: 2 },
  smallButton: {
    borderWidth: 1,
    borderColor: '#CBD8CC',
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  smallButtonText: { color: '#315B45', fontWeight: '700', fontSize: 13 },
  deleteButton: {
    backgroundColor: '#B45D54',
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  deleteButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
});
