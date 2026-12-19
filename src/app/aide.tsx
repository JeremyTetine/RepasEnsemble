import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

const SECTIONS = [
  {
    title: '1. Crée ton compte',
    body: 'Sur la page d’accueil, clique sur « Inscris-toi », puis indique ton prénom, ton adresse e-mail et un mot de passe. Connecte-toi ensuite avec ton adresse e-mail et ton mot de passe.',
  },
  {
    title: '2. Crée ta famille, ou rejoins celle d’un proche',
    body: 'Une fois connecté, crée ta famille : tu en deviens l’administrateur. Si un proche t’a envoyé un lien d’invitation, crée ton compte avec la même adresse e-mail que celle de l’invitation, puis, sur l’écran de création de famille, colle le lien dans « Ou rejoins une famille », clique sur « Vérifier le lien », puis sur « Rejoindre la famille ». Tu peux aussi cliquer directement sur le lien.',
  },
  {
    title: '3. Invite tes proches',
    body: 'Depuis l’écran Invitations, envoie une invitation par e-mail, ou partage le lien copiable et le QR code. Chaque proche crée son compte, clique le lien, et rejoint ta famille.',
  },
  {
    title: '4. Mets le site sur ton écran d’accueil',
    body: 'Sur Android avec Chrome : menu ⋮ puis « Installer l’application ». Sur iPhone avec Safari : bouton Partager puis « Sur l’écran d’accueil ». Sur PC avec Edge : menu ⋯, Applications, « Installer ce site comme une application ». Tu auras une icône Repas Ensemble, comme une vraie appli.',
  },
  {
    title: '5. Réponds au sondage chaque semaine',
    body: 'Dans l’onglet Sondage, dis pour chaque déjeuner et dîner si tu es présent, absent ou incertain. La semaine va du lundi au dimanche, et les réponses se clôturent le jeudi à 14 h. Avec la flèche en haut, tu peux aussi répondre à l’avance pour les semaines suivantes.',
  },
  {
    title: '6. Menus et courses',
    body: 'Choisissez les menus ensemble dans le planning, retrouvez vos recettes dans l’onglet Recettes, et la liste de courses se prépare dans l’onglet Courses. Le Stock suit ce qu’il reste à la maison, le Calendrier vos événements, et l’Historique vos semaines passées.',
  },
  {
    title: '7. Retrouve tes semaines dans l’Historique',
    body: 'Dans l’onglet Historique, chaque semaine s’affiche en tableau, avec la date précise de chaque jour, les plats et qui mange, pour prévoir les proportions. Les semaines à venir apparaissent dès que quelqu’un y répond au sondage. Clique sur le titre d’une semaine pour déplier ou replier son tableau.',
  },
];

export default function AideScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Comment utiliser Repas Ensemble</Text>
        <Text style={styles.intro}>
          Organise les repas de ta famille : chacun dit quand il est là, vous
          choisissez les menus ensemble, et la liste de courses se prépare
          toute seule.
        </Text>
        {SECTIONS.map(section => (
          <View key={section.title} style={styles.card}>
            <Text style={styles.cardTitle}>{section.title}</Text>
            <Text style={styles.cardBody}>{section.body}</Text>
          </View>
        ))}
        <View style={styles.contactCard}>
          <Text style={styles.contactTitle}>Une question, un blocage ?</Text>
          <Text style={styles.contactBody}>
            Écris à Jérémy : jeremy.zolver@gmail.com. Pour toute autre
            demande, c’est aussi la bonne adresse.
          </Text>
        </View>
        <Pressable style={styles.button} onPress={() => router.replace('/')}>
          <Text style={styles.buttonText}>Retour à l’accueil</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F5EF' },
  content: { padding: 22, maxWidth: 760, width: '100%', alignSelf: 'center' },
  title: { color: '#315B45', fontSize: 28, fontWeight: '800', marginBottom: 10 },
  intro: { color: '#4A5A4F', fontSize: 16, lineHeight: 23, marginBottom: 18 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginBottom: 12 },
  cardTitle: { color: '#315B45', fontSize: 18, fontWeight: '700', marginBottom: 6 },
  cardBody: { color: '#3D4A40', fontSize: 15, lineHeight: 22 },
  contactCard: { backgroundColor: '#315B45', borderRadius: 16, padding: 18, marginBottom: 16 },
  contactTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', marginBottom: 6 },
  contactBody: { color: '#FFFFFF', fontSize: 15, lineHeight: 22 },
  button: { backgroundColor: '#E9EFE9', borderRadius: 13, padding: 16, alignItems: 'center', marginBottom: 24 },
  buttonText: { color: '#315B45', fontSize: 16, fontWeight: '700' },
});
