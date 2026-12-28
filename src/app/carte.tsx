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
import { useCurrentMember } from '@/contexts/UserContext';
import { supabase } from '@/lib/supabase';
import { getParisWeek } from '@/lib/week';

type Branche = {
  titre: string;
  texte: string;
  couleur: string;
  fond: string;
  fleche: string;
  cases?: string[];
};

const BRANCHES: Branche[] = [
  {
    titre: '🍽️ Le sondage',
    texte: 'Qui vient manger, semaine du lundi au dimanche, réponses clôturées le jeudi à 14 h.',
    couleur: '#B45309',
    fond: '#F3E2C4',
    fleche: '↖',
  },
  {
    titre: '🛒 Les menus',
    texte: 'Les menus choisis ensemble, partagés en un geste sur WhatsApp.',
    couleur: '#1D4ED8',
    fond: '#D8E6FA',
    fleche: '↗',
  },
  {
    titre: '📖 Recettes Ensemble',
    texte: 'Le site compagnon : recettes personnelles, stock de la maison et liste de courses.',
    couleur: '#BE123C',
    fond: '#F8D9E4',
    fleche: '←',
  },
  {
    titre: '👨‍👩‍👧‍👦 La famille',
    texte: 'Invitations par lien, anniversaires et calendrier des événements.',
    couleur: '#DB2777',
    fond: '#F8DEE9',
    fleche: '→',
  },
  {
    titre: '🗂️ L’historique',
    texte: 'Semaines passées et à venir en tableaux, avec les dates, pour prévoir les proportions.',
    couleur: '#A16207',
    fond: '#E8E4DE',
    fleche: '↙',
  },
  {
    titre: '🤝 Nos partenaires',
    texte: 'Ils arrivent bientôt, les cases sont déjà prêtes.',
    couleur: '#0369A1',
    fond: '#DCEEF8',
    fleche: '↘',
    cases: ['Partenaire 1 · bientôt', 'Partenaire 2 · bientôt'],
  },
  {
    titre: '❤️ Merci à tous les contributeurs',
    texte: 'Merci à celles et ceux qui ont participé à la construction du site.',
    couleur: '#D64541',
    fond: '#FDE3E1',
    fleche: '↓',
    cases: [
      '🤖 IA et développement : ChatGPT, Cline, CodeGPT, Copilot, Muse',
      '🛠️ Technologies : Supabase, GitHub',
      '🧪 Tests et retours : ma famille',
      'Et tous ceux qui ont contribué de près ou de loin…',
    ],
  },
];

function CarteBranche({
  branche,
  anim,
  cote,
}: {
  branche: Branche;
  anim: Animated.Value;
  cote: 'gauche' | 'droite' | 'centre';
}) {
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
      style={[
        styles.branche,
        { backgroundColor: branche.fond, borderColor: branche.couleur },
        style,
      ]}
    >
      <Text
        style={[
          styles.fleche,
          { color: branche.couleur },
          cote === 'gauche' && styles.flecheDroite,
          cote === 'droite' && styles.flecheGauche,
        ]}
      >
        {cote === 'centre' ? '↓' : branche.fleche}
      </Text>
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
}

function CompteurRepas() {
  const { currentMember } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const [visible, setVisible] = useState(false);
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    if (!familyId) return;
    let annule = false;
    async function charger() {
      const semaineActuelle = getParisWeek(new Date()).startKey;
      const { data, error } = await supabase
        .from('meal_responses')
        .select('week_start, day_index, meal_id, status')
        .eq('family_id', familyId)
        .lt('week_start', semaineActuelle)
        .limit(5000);
      if (annule || error || !data) return;
      const repas = new Set<string>();
      for (const ligne of data) {
        if (ligne.status === 'present') {
          repas.add(`${ligne.week_start}-${ligne.day_index}-${ligne.meal_id}`);
        }
      }
      setTotal(repas.size);
    }
    charger();
    return () => {
      annule = true;
    };
  }, [familyId]);

  if (!familyId) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Compteur de repas ensemble"
      onPress={() => setVisible(true)}
      style={styles.compteurBox}
    >
      <Text style={styles.compteurText}>
        {visible
          ? total === null
            ? '🍽️ Je compte vos repas ensemble…'
            : `🍽️ ${total} repas déjà partagés ensemble, et ce n’est que le début !`
          : '🤫 Un compteur caché… touche pour le découvrir'}
      </Text>
    </Pressable>
  );
}

function BadgesFamille() {
  const { currentMember } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const [badges, setBadges] = useState<{ titre: string; debloque: boolean }[] | null>(null);

  useEffect(() => {
    if (!familyId) return;
    let annule = false;
    async function charger() {
      const semaineActuelle = getParisWeek(new Date()).startKey;
      const [reponses, recettes, membres] = await Promise.all([
        supabase
          .from('meal_responses')
          .select('week_start, day_index, meal_id, status')
          .eq('family_id', familyId)
          .lt('week_start', semaineActuelle)
          .limit(5000),
        supabase
          .from('family_recipes')
          .select('id')
          .eq('family_id', familyId)
          .limit(500),
        supabase
          .from('family_members')
          .select('id, birth_date')
          .eq('family_id', familyId)
          .limit(100),
      ]);
      if (annule) return;
      const repas = new Set<string>();
      for (const ligne of reponses.data || []) {
        if (ligne.status === 'present') {
          repas.add(`${ligne.week_start}-${ligne.day_index}-${ligne.meal_id}`);
        }
      }
      const nbRecettes = (recettes.data || []).length;
      const nbMembres = (membres.data || []).length;
      const anniversaire = (membres.data || []).some(membre => membre.birth_date);
      setBadges([
        { titre: '🏅 Première famille', debloque: true },
        { titre: '🍽️ Premier repas ensemble', debloque: repas.size >= 1 },
        { titre: '🎉 10 repas ensemble', debloque: repas.size >= 10 },
        { titre: '📖 Carnet bien rempli, 5 recettes', debloque: nbRecettes >= 5 },
        { titre: '🎂 Anniversaire renseigné', debloque: anniversaire },
        { titre: '👨‍👩‍👧‍👦 Grande famille, 5 membres', debloque: nbMembres >= 5 },
      ]);
    }
    charger();
    return () => {
      annule = true;
    };
  }, [familyId]);

  if (!familyId || !badges) return null;
  return (
    <View style={styles.badgesBox}>
      <Text style={styles.badgesTitle}>🏆 Badges de la famille</Text>
      {badges.map(badge => (
        <Text
          key={badge.titre}
          style={[styles.badgeText, !badge.debloque && styles.badgeVerrouille]}
        >
          {badge.debloque ? '✅' : '🔒'} {badge.titre}
        </Text>
      ))}
    </View>
  );
}

export default function CarteScreen() {
  const { width } = useWindowDimensions();
  const isPhone = width < 700;
  const [logoAnim] = useState(() => new Animated.Value(0));
  const [nuit, setNuit] = useState(false);
  const [motVisible, setMotVisible] = useState(false);
  const [retourTaps, setRetourTaps] = useState<{ count: number; last: number }>({ count: 0, last: 0 });
  const [brancheAnims] = useState(() =>
    BRANCHES.map(() => new Animated.Value(0))
  );

  useEffect(() => {
    Animated.sequence([
      Animated.timing(logoAnim, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      }),
      Animated.stagger(
        1200,
        brancheAnims.map(anim =>
          Animated.timing(anim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          })
        )
      ),
    ]).start();
  }, [brancheAnims, logoAnim]);

function onRetourPress() {
    const maintenant = Date.now();
    const count = maintenant - retourTaps.last < 600 ? retourTaps.count + 1 : 1;
    if (count >= 2) {
      setRetourTaps({ count: 0, last: maintenant });
      setNuit(valeur => !valeur);
      return;
    }
    setRetourTaps({ count, last: maintenant });
    setTimeout(() => {
      setRetourTaps(actuel => {
        if (actuel.count === 1 && Date.now() - actuel.last >= 600) {
          router.push('/' as never);
          return { count: 0, last: 0 };
        }
        return actuel;
      });
    }, 650);
  }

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

const logo = (
    <Animated.View style={[styles.logoCard, logoStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Mot de la famille"
        onPress={() => setMotVisible(valeur => !valeur)}
        style={styles.logoPressable}
      >
        <Text style={styles.logoEmoji}>🍽️</Text>
        <Text style={styles.logoTitle}>Repas Ensemble</Text>
        <Text style={styles.logoSubtitle}>
          Organise les repas de ta famille, simplement.
        </Text>
        {motVisible ? (
          <Text style={styles.motFamille}>
            🍽️ Bienvenue dans le coin secret du site ! Ici, pas de sondage,
            pas de courses, juste un merci géant à toute la famille : à ceux
            qui répondent à temps, à ceux qui répondent en retard, à ceux qui
            disent « je sais pas, comme vous voulez » et qui finissent par
            manger deux parts. Repas Ensemble existe grâce à vous, vos
            appétits, vos idées de menus et vos « on mange quoi ce soir ? ».
            Continuez comme ça, je m’occupe du site, vous vous occupez de
            venir manger. — Jérémy, chef de la carte mentale
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );

  return (
    <SafeAreaView style={[styles.container, nuit && styles.containerNuit]}>
      <ScrollView contentContainerStyle={styles.content}>
        {nuit ? <Text style={styles.etoiles}>✨ ⭐ ✨ 🌙 ✨ ⭐ ✨</Text> : null}
        {isPhone ? (
          <>
            {logo}
            <View style={styles.branches}>
              {BRANCHES.map((branche, index) => (
                <CarteBranche
                  key={branche.titre}
                  branche={branche}
                  anim={brancheAnims[index]}
                  cote="centre"
                />
              ))}
            </View>
          </>
        ) : (
          <>
            <View style={styles.cartePc}>
              <View style={styles.colonne}>
                {[0, 2, 4].map(index => (
                  <CarteBranche
                    key={BRANCHES[index].titre}
                    branche={BRANCHES[index]}
                    anim={brancheAnims[index]}
                    cote="gauche"
                  />
                ))}
              </View>
              <View style={styles.centre}>{logo}</View>
              <View style={styles.colonne}>
                {[1, 3, 5].map(index => (
                  <CarteBranche
                    key={BRANCHES[index].titre}
                    branche={BRANCHES[index]}
                    anim={brancheAnims[index]}
                    cote="droite"
                  />
                ))}
              </View>
            </View>
            <View style={styles.brancheBas}>
              <CarteBranche
                branche={BRANCHES[6]}
                anim={brancheAnims[6]}
                cote="centre"
              />
            </View>
          </>
        )}

        <CompteurRepas />
        <BadgesFamille />
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/aide' as never)}
          style={styles.tutoButton}
        >
          <Text style={styles.tutoText}>Découvrir le tutoriel</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onRetourPress}
          style={styles.backButton}
        >
          <Text style={styles.backText}>Retour au sondage</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  containerNuit: { backgroundColor: '#10182E' },
  etoiles: { fontSize: 22, textAlign: 'center', marginBottom: 8 },
  logoPressable: { alignItems: 'center' },
  motFamille: { color: '#5C4632', fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 12 },
  badgesBox: { backgroundColor: '#DCEBFA', borderColor: '#3A7BD5', borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 12, width: '100%', maxWidth: 520 },
  badgesTitle: { color: '#24507E', fontSize: 16, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  badgeText: { color: '#24352B', fontSize: 14, lineHeight: 21 },
  badgeVerrouille: { color: '#8A94A0' },
  compteurBox: { backgroundColor: '#F3E2C4', borderColor: '#B45309', borderWidth: 1, borderStyle: 'dashed', borderRadius: 14, padding: 12, marginTop: 14, alignItems: 'center' },
  compteurText: { color: '#245C44', fontSize: 14, textAlign: 'center' },
  content: { padding: 12, paddingTop: 92, paddingBottom: 20, alignItems: 'center' },
  logoCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#4338CA',
    borderWidth: 3,
    borderRadius: 28,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 12,
    maxWidth: 320,
    width: '100%',
  },
  logoEmoji: { fontSize: 44, marginBottom: 4 },
  logoTitle: { color: '#4338CA', fontSize: 24, fontWeight: '800', textAlign: 'center' },
  logoSubtitle: { color: '#4A5470', fontSize: 13, textAlign: 'center', marginTop: 6 },
  cartePc: {
    width: '100%',
    maxWidth: 1180,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  colonne: { flex: 1, maxWidth: 320, gap: 10 },
  centre: { flexShrink: 1, alignItems: 'center', justifyContent: 'center' },
  brancheBas: { width: '100%', maxWidth: 620, marginTop: 10 },
  branches: { width: '100%', maxWidth: 520, gap: 14 },
  branche: {
    borderWidth: 2,
    borderRadius: 20,
    padding: 11,
    position: 'relative',
  },
  fleche: {
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 4,
  },
  flecheDroite: { textAlign: 'right' },
  flecheGauche: { textAlign: 'left' },
  brancheTitre: { fontSize: 15, fontWeight: '800', marginBottom: 3 },
  brancheTexte: { color: '#24352B', fontSize: 12, lineHeight: 16 },
  caseVide: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C9D3C9',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingVertical: 5,
    paddingHorizontal: 8,
    marginTop: 5,
  },
  caseTexte: { color: '#78847B', fontSize: 11, textAlign: 'center' },
  tutoButton: {
    backgroundColor: '#3A7BD5',
    borderRadius: 16,
    paddingVertical: 9,
    paddingHorizontal: 20,
    marginTop: 12,
  },
  tutoText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  backButton: {
    backgroundColor: '#4338CA',
    borderRadius: 16,
    paddingVertical: 9,
    paddingHorizontal: 20,
    marginTop: 8,
  },
  backText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
