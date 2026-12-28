import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Para({ children }: { children: React.ReactNode }) {
  return <Text style={styles.para}>{children}</Text>;
}

export default function LegalScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>‹ Retour</Text>
        </Pressable>
        <Text style={styles.title}>Confidentialité & mentions légales</Text>
        <Text style={styles.subtitle}>
          Ce que l’application stocke, pourquoi, et comment exercer vos droits.
        </Text>

        <Section title="1 · Données collectées">
          <Para>
            Repas Ensemble stocke uniquement ce qui sert à organiser les repas
            de votre famille :
          </Para>
          <Para>
            • Compte : adresse e-mail et identifiant de connexion (gérés par
            Supabase Auth).
          </Para>
          <Para>
            • Famille : nom du foyer, prénoms des membres, dates de
            naissance (utilisées pour les anniversaires et les suggestions
            d’invités — les dates restent dans votre famille, jamais
            publiques).
          </Para>
          <Para>
            • Planning : présences, invités, plats des menus, répartition
            des repas, réponses aux sondages.
          </Para>
          <Para>
            • Préférences : allergies, aliments évités et restrictions
            alimentaires déclarés par chaque membre. Ces informations sont
            sensibles : elles ne servent qu’à afficher des alertes aux
            membres de votre famille et ne sont jamais partagées hors de
            celle-ci.
          </Para>
          <Para>
            • Courses & stock : liste de courses, articles en stock et
            dépenses de la semaine.
          </Para>
        </Section>

        <Section title="2 · Utilisation et hébergement">
          <Para>
            Les données servent exclusivement au fonctionnement de
            l’application (planning, rappels, liste de courses, récapitulé
            hebdomadaire par e-mail). Elles ne sont ni vendues, ni
            partagées avec des tiers à des fins publicitaires.
          </Para>
          <Para>
            L’application est hébergée par Expo (repasensemble.expo.app) et
            la base de données par Supabase, dans l’Union européenne
            (région eu-west-3). L’authentification et le stockage
            respectent les politiques d’accès par famille (RLS) : chaque
            famille ne voit que ses propres données.
          </Para>
        </Section>

        <Section title="3 · Conservation et suppression">
          <Para>
            Les données sont conservées tant que votre compte existe. Vous
            pouvez à tout moment :
          </Para>
          <Para>
            • Exporter vos données : l’écran Historique propose un export
            CSV et PDF des repas passés.
          </Para>
          <Para>
            • Quitter une famille : un membre peut quitter le foyer depuis
            l’écran d’invitation.
          </Para>
          <Para>
            • Supprimer votre compte et toutes vos données personnelles :
            écran Profil → « Supprimer mon compte ». La suppression est
            définitive et efface les données associées à votre compte.
          </Para>
        </Section>

        <Section title="4 · Cookies et stockage local">
          <Para>
            L’application utilise le stockage local du navigateur
            (localStorage) pour mémoriser votre session de connexion et
            préférences d’affichage. Aucun cookie publicitaire n’est
            déposé. Si vous ajoutez l’application à votre écran
            d’accueil, elle fonctionne hors connexion pour la
            consultation, avec synchronisation au retour du réseau.
          </Para>
        </Section>

        <Section title="5 · Mentions légiales">
          <Para>
            Éditeur : Repas Ensemble — projet indépendant d’organisation
            familiale des repas. Contact : via l’écran Aide de
            l’application.
          </Para>
          <Para>
            Hébergement : application web servie par Expo ; base de
            données et authentification par Supabase (Supabase Inc.).
          </Para>
          <Para>
            Propriété intellectuelle : le nom « Repas Ensemble », le
            logo et les contenus de l’application sont la propriété de
            l’éditeur. Les contenus saisis par les familles (menus,
            notes, recettes) restent leur propriété.
          </Para>
          <Para>
            Responsabilité : l’application est fournie « en l’état ».
            Les suggestions de menus et les informations de
            péremption sont indicatives — vérifiez toujours les dates et
            les allergènes avant consommation. L’éditeur ne saurait être
            tenu responsable des erreurs de saisie des utilisateurs.
          </Para>
          <Para>Dernière mise à jour : décembre 2026.</Para>
        </Section>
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
  backButton: { alignSelf: 'flex-start', marginBottom: 10 },
  backText: { color: '#57534E', fontSize: 16, fontWeight: '700' },
  title: { color: '#24352B', fontSize: 26, fontWeight: '800' },
  subtitle: {
    color: '#78847B',
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 18,
  },
  section: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 16,
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#24352B',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 10,
  },
  para: {
    color: '#4B5563',
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 8,
  },
});
