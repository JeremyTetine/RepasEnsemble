import { useEffect, useState } from 'react';
import {
  Animated,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';

type Branche = {
  titre: string;
  texte: string;
  couleur: string;
  fond: string;
  cases?: string[];
};

const BRANCHES: Branche[] = [
  {
    titre: '🍽️ Le sondage',
    texte: 'Qui vient manger, semaine du lundi au dimanche, réponses clôturées le jeudi à 14 h.',
    couleur: '#2E7D5B',
    fond: '#DFF2E4',
  },
  {
    titre: '🛒 Menus et courses',
    texte: 'Les menus choisis ensemble, la liste de courses préparée toute seule.',
    couleur: '#D64541',
    fond: '#FDE3E1',
  },
  {
    titre: '📖 Recettes et stock',
    texte: 'Le carnet de recettes de la famille et ce qu’il reste à la maison.',
    couleur: '#C47F2A',
    fond: '#FFF3E4',
  },
  {
    titre: '👨‍👩‍👧‍👦 La famille',
    texte: 'Invitations par lien, anniversaires et calendrier des événements.',
    couleur: '#3A7BD5',
    fond: '#DCEBFA',
  },
  {
    titre: '🗂️ L’historique',
    texte: 'Semaines passées et à venir en tableaux, avec les dates, pour prévoir les proportions.',
    couleur: '#2E7D5B',
    fond: '#EAF7EE',
  },
  {
    titre: '🤝 Nos partenaires',
    texte: 'Ils arrivent bientôt, les cases sont déjà prêtes.',
    couleur: '#3A7BD5',
    fond: '#DCEBFA',
    cases: ['Partenaire 1 · bientôt', 'Partenaire 2 · bientôt'],
  },
  {
    titre: '❤️ Merci à tous les contributeurs',
    texte: 'Merci à celles et ceux qui ont participé à la construction du site.',
    couleur: '#D64541',
    fond: '#FDE3E1',
    cases: [
      '🤖 IA et développement : ChatGPT, Cline, CodeGPT, Copilot, Muse',
      '🛠️ Technologies : Supabase, GitHub',
      '🧪 Tests et retours : ma famille',
      'Et tous ceux qui ont contribué de près ou de loin…',
    ],
  },
];

export default function CarteScreen() {
  const { width } = useWindowDimensions();
  const isPhone = width < 700;
  const [logoAnim] = useState(() => new Animated.Value(0));
  const [brancheAnims] = useState(() =>
    BRANCHES.map(() => new Animated.Value(0))
  );

  useEffect(() => {
    Animated.sequence([
      Animated.timing(logoAnim, {
        toValue: 1,
        duration: 700,
        useNativeDriver: true,
      }),
      Animated.stagger(
        180,
        brancheAnims.map(anim =>
          Animated.timing(anim, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          })
        )
      ),
    ]).start();
  }, [brancheAnims, logoAnim]);

  const logoStyle = {
    opacity: logoAnim,
    transform: [
      {
        scale: logoAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [0.6, 1],
        }),
      },
    ],
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Animated.View style={[styles.logoCard, logoStyle]}>
          <Text style={styles.logoEmoji}>🍽️</Text>
          <Text style={styles.logoTitle}>Repas Ensemble</Text>
          <Text style={styles.logoSubtitle}>
            Organise les repas de ta famille, simplement.
          </Text>
        </Animated.View>

        <View style={[styles.branches, !isPhone && styles.branchesPc]}>
          {BRANCHES.map((branche, index) => {
            const anim = brancheAnims[index];
            const style = {
              opacity: anim,
              transform: [
                {
                  translateY: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [24, 0],
                  }),
                },
                {
                  scale: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.92, 1],
                  }),
                },
              ],
            };
            return (
              <Animated.View
                key={branche.titre}
                style={[
                  styles.branche,
                  !isPhone && styles.branchePc,
                  { backgroundColor: branche.fond, borderColor: branche.couleur },
                  style,
                ]}
              >
                <Text style={[styles.brancheTitre, { color: branche.couleur }]}>
                  {branche.titre}
                </Text>
                <Text style={styles.brancheTexte}>{branche.texte}</Text>
                {branche.cases?.map(caseTexte => (
                  <View key={caseTexte} style={styles.caseVide}>
                    <Text style={styles.caseTexte}>{caseTexte}</Text>
                  </View>
                ))}
              </Animated.View>
            );
          })}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/aide' as never)}
          style={styles.tutoButton}
        >
          <Text style={styles.tutoText}>Découvrir le tutoriel</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/' as never)}
          style={styles.backButton}
        >
          <Text style={styles.backText}>Retour au sondage</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFF9F2' },
  content: { padding: 20, paddingBottom: 48, alignItems: 'center' },
  logoCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#2E7D5B',
    borderWidth: 3,
    borderRadius: 28,
    paddingVertical: 28,
    paddingHorizontal: 36,
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 28,
    maxWidth: 520,
    width: '100%',
  },
  logoEmoji: { fontSize: 72, marginBottom: 8 },
  logoTitle: { color: '#2E7D5B', fontSize: 34, fontWeight: '800', textAlign: 'center' },
  logoSubtitle: { color: '#4A6B5A', fontSize: 16, textAlign: 'center', marginTop: 6 },
  branches: { width: '100%', maxWidth: 520, gap: 14 },
  branchesPc: {
    maxWidth: 980,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  branche: {
    borderWidth: 2,
    borderRadius: 20,
    padding: 18,
  },
  branchePc: { width: '31%', minWidth: 260 },
  brancheTitre: { fontSize: 19, fontWeight: '800', marginBottom: 6 },
  brancheTexte: { color: '#24352B', fontSize: 15, lineHeight: 22 },
  caseVide: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C9D3C9',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 10,
  },
  caseTexte: { color: '#78847B', fontSize: 14, textAlign: 'center' },
  tutoButton: {
    backgroundColor: '#3A7BD5',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 28,
    marginTop: 28,
  },
  tutoText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  backButton: {
    backgroundColor: '#2E7D5B',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 28,
    marginTop: 12,
  },
  backText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
