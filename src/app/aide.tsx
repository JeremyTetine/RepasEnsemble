import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

const SECTIONS = [
  {
    title: '0. Le sondage express, sans compte',
    body: 'Pour un événement ponctuel (dîner, anniversaire, sortie entre amis), crée un sondage en 1 minute : titre + dates ou repas, puis partage le lien généré. Chaque invité ouvre le lien sur son téléphone, indique son prénom, coche présent ou absent pour chaque date et ajoute ses invités, sans compte ni e-mail. Le récapitulatif « Qui est là ? » affiche les noms et le total de personnes par date. Chacun peut modifier ou retirer sa réponse depuis le même appareil. Pour créer un sondage, ouvre https://repasensemble.expo.app/poll/new .',
  },
  {
    title: '1. Crée ton compte',
    body: 'Sur la page d’accueil, clique sur « Inscris-toi », puis indique ton prénom, ton adresse e-mail et un mot de passe. Tu recevras un e-mail de confirmation, pense a regarder tes courriers indesirables (spams). Le bouton « Continuer avec Google » permet aussi de créer ton compte ou te connecter en un geste (s’il affiche un message d’indisponibilité, utilise l’e-mail et le mot de passe).',
  },
  {
    title: '2. Crée ta famille, ou rejoins celle d’un proche',
    body: 'Une fois connecté, crée ta famille : tu en deviens l’administrateur. L’écran te propose deux étapes : « 1 · Crée ta famille » pour choisir le nom du foyer, ou « 2 · Ou rejoins une famille » si un proche t’a envoyé un lien d’invitation — colle-le dans le champ prévu, vérifie-le, puis rejoins. Tu peux aussi cliquer directement sur le lien reçu. Après la création, un écran de bienvenue te propose d’inviter tes proches par WhatsApp en un geste, ou d’explorer l’app d’abord.',
  },
  {
    title: '3. Invite tes proches',
    body: 'En haut de l’écran Invitations, la carte « Lien familial à partager » te donne un lien unique pour toute la famille, envoyable en un geste par WhatsApp ou SMS, ou copiable. Chaque invitation précise propose aussi « Partager… », « WhatsApp » et « SMS » : un message déjà rédigé avec ton lien est envoyé. Tu peux aussi inviter par e-mail, copier le lien ou montrer le QR code. Chaque proche crée son compte, clique le lien, et rejoint ta famille.',
  },
  {
    title: '4. Mets le site sur ton écran d’accueil',
    body: 'Sur Android avec Chrome : menu ⋮ puis « Installer l’application ». Sur iPhone avec Safari : bouton Partager puis « Sur l’écran d’accueil ». Sur PC avec Edge : menu ⋯, Applications, « Installer ce site comme une application ». Quand ton navigateur le permet, une carte « Installer Repas Ensemble » s’affiche toute seule sur la page de connexion et le sondage : un clic suffit. Tu auras une icône Repas Ensemble, comme une vraie appli.',
  },
  {
    title: '5. Réponds au sondage chaque semaine',
    body: 'Dans l’onglet Sondage, dis pour chaque déjeuner et dîner si tu es présent ou absent, avec le nombre d\'invités. Sur chaque repas de la semaine, deux boutons « ✅ Je suis là » / « ❌ Pas là » (ou « Présent » / « Absent » pour les jours suivants) enregistrent ta réponse en un geste. Le nombre d’invités se saisit directement sur la carte, et « Effacer » retire ta réponse si besoin. Si un événement du calendrier ou un anniversaire tombe ce jour-là, son nom s\'affiche dans l\'en-tête du jour et un rappel t\'invite à compter les invités supplémentaires. Dès qu\'un menu est prévu, la carte « Partager le menu de la semaine » envoie le menu jour par jour par WhatsApp, SMS ou partage. La semaine va du lundi au dimanche, et les réponses se clôturent le jeudi à 14 h. Le tableau récapitulatif de tes réponses est repliable : touche son titre pour l\'ouvrir ou le fermer.',
  },
{
    title: '6. Les onglets de la barre',
    body: 'La barre du haut affiche les onglets du site : Sondage, Calendrier, Historique et Famille. Le bouton « 📖 Recettes » à côté du logo ouvre Recettes Ensemble, le site compagnon pour tes recettes personnelles, avec le même compte. Dans Mon compte, active les notifications sur ton appareil pour etre rappele dimanche 20 h et jeudi 10 h si tes reponses ne sont pas finies. Un bouton « Ouvrir Recettes Ensemble » dans Mon compte mene aussi au site compagnon.',
  },
  {
    title: '7. Le menu sur téléphone',
    body: 'Sur téléphone, le bouton ☰ en haut à droite ouvre le menu : Famille, Mon compte et Aide. Mon compte sert à changer ton prénom, ton mot de passe et ta date d’anniversaire. Sur PC, Famille est directement dans la barre, et l’aide se trouve sous le dimanche du sondage.',
  },
  {
    title: '8. Retrouve tes semaines dans l’Historique',
    body: 'Dans l’onglet Historique, chaque semaine s’affiche en tableau, avec la date précise de chaque jour, les plats et qui mange, pour prévoir les proportions. Les semaines à venir apparaissent dès que quelqu’un y répond au sondage. Clique sur le titre d’une semaine pour déplier ou replier son tableau.',
  },
  {
    title: '9. La carte mentale du site',
    body: 'Clique sur « 🍽️ Repas Ensemble » à gauche de la barre d’onglets : le logo s’affiche en grand, avec une carte mentale qui résume le site, ses partenaires et ses remerciements.',
  },
  {
    title: '10. Les fonctions cachées, pour les curieux',
    body: '🤫 Le dimanche soir après 18 h, un message secret apparaît sous le sondage. 🌙 Sur la carte mentale, clique 2 fois sur « Retour au sondage » pour le mode nuit étoilé, clique sur le logo central pour le mot de la famille, et découvre en bas le compteur de repas ensemble et les badges de ta famille.',
  },
  {
    title: '11. L’équilibre des menus en kcal et kJ',
    body: '⚖️ L’équilibre des menus en kcal et kJ se gère désormais dans Recettes Ensemble : chaque recette peut indiquer ses kcal par portion et ses étiquettes (légumes, protéine, féculent, poisson, viande, végétarien, dessert), avec conversion automatique en kJ.',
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
        <Pressable
          style={styles.legalLink}
          onPress={() => router.push('/legal' as never)}
        >
          <Text style={styles.legalLinkText}>
            🔒 Confidentialité & mentions légales
          </Text>
        </Pressable>
        <Pressable style={styles.button} onPress={() => router.replace('/')}>
          <Text style={styles.buttonText}>Retour à l’accueil</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  content: { padding: 22, maxWidth: 760, width: '100%', alignSelf: 'center' },
  title: { color: '#57534E', fontSize: 28, fontWeight: '800', marginBottom: 10 },
  intro: { color: '#4A5A4F', fontSize: 16, lineHeight: 23, marginBottom: 18 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginBottom: 12 },
  cardTitle: { color: '#57534E', fontSize: 18, fontWeight: '700', marginBottom: 6 },
  cardBody: { color: '#3D4A40', fontSize: 15, lineHeight: 22 },
  contactCard: { backgroundColor: '#57534E', borderRadius: 16, padding: 18, marginBottom: 16 },
  contactTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', marginBottom: 6 },
  contactBody: { color: '#FFFFFF', fontSize: 15, lineHeight: 22 },
  legalLink: { alignSelf: 'center', marginBottom: 14, padding: 8 },
  legalLinkText: { color: '#78847B', fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' },
  button: { backgroundColor: '#E8E4DE', borderRadius: 13, padding: 16, alignItems: 'center', marginBottom: 24 },
  buttonText: { color: '#57534E', fontSize: 16, fontWeight: '700' },
});
