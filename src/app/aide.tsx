import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

const SECTIONS = [
  {
    icon: '⚡',
    title: 'Le sondage express, sans compte',
    body: 'Pour un événement ponctuel (dîner, anniversaire, sortie entre amis), crée un sondage en 1 minute : titre + dates ou repas, puis partage le lien généré. Chaque invité ouvre le lien sur son téléphone, indique son prénom, coche présent ou absent pour chaque date et ajoute ses invités, sans compte ni e-mail. Le récapitulatif « Qui est là ? » affiche les noms et le total de personnes par date. Chacun peut modifier ou retirer sa réponse depuis le même appareil. Pour créer un sondage, ouvre https://repasensemble.expo.app/poll/new .',
  },
  {
    icon: '👤',
    title: 'Crée ton compte',
    body: 'Sur la page d’accueil, clique sur « Inscris-toi », puis indique ton prénom, ton adresse e-mail et un mot de passe. Tu recevras un e-mail de confirmation, pense à regarder tes courriers indésirables (spams). Le bouton « Continuer avec Google » permet aussi de créer ton compte ou te connecter en un geste (s’il affiche un message d’indisponibilité, utilise l’e-mail et le mot de passe).',
  },
  {
    icon: '🏠',
    title: 'Crée ta famille, ou rejoins celle d’un proche',
    body: 'Une fois connecté, crée ta famille : tu en deviens l’administrateur. L’écran te propose deux étapes : « 1 · Crée ta famille » pour choisir le nom du foyer, ou « 2 · Ou rejoins une famille » si un proche t’a envoyé un lien d’invitation — colle-le dans le champ prévu, vérifie-le, puis rejoins. Tu peux aussi cliquer directement sur le lien reçu. Après la création, un écran de bienvenue te propose d’inviter tes proches par WhatsApp en un geste, ou d’explorer l’app d’abord.',
  },
  {
    icon: '✉️',
    title: 'Invite tes proches',
    body: 'Dans l’onglet Famille → « Ma famille », trois façons d’inviter : par e-mail, par lien familial ou par QR code. Pour ta sécurité, le lien et le QR code ne s’affichent qu’au moment où tu les crées : envoie-les tout de suite par WhatsApp, SMS ou copie. Dans la liste des invitations envoyées, « Renvoyer (nouveau lien) » crée un nouveau lien pour la même personne et annule l’ancien ; « Révoquer » invalide un lien sans l’utiliser. L’invité doit utiliser exactement l’adresse e-mail invitée. Chaque proche crée son compte, clique le lien, et rejoint ta famille.',
  },
  {
    icon: '📲',
    title: 'Mets le site sur ton écran d’accueil',
    body: 'Sur Android avec Chrome : menu ⋮ puis « Installer l’application ». Sur iPhone avec Safari : bouton Partager puis « Sur l’écran d’accueil ». Sur PC avec Edge : menu ⋯, Applications, « Installer ce site comme une application ». Quand ton navigateur le permet, une carte « Installer Repas Ensemble » s’affiche toute seule sur la page de connexion et le sondage : un clic suffit. Tu auras une icône Repas Ensemble, comme une vraie appli.',
  },
  {
    icon: '✅',
    title: 'Réponds au sondage chaque semaine',
    body: 'Dans l’onglet Sondage, dis pour chaque déjeuner et dîner si tu es présent ou absent, avec le nombre d’invités. Sur chaque repas de la semaine, deux boutons « ✅ Je suis là » / « ❌ Pas là » (ou « Présent » / « Absent » pour les jours suivants) enregistrent ta réponse en un geste. Le nombre d’invités se saisit directement sur la carte, et « Effacer » retire ta réponse si besoin. Si un événement du calendrier ou un anniversaire tombe ce jour-là, son nom s’affiche dans l’en-tête du jour et un rappel t’invite à compter les invités supplémentaires. Le tableau récapitulatif de tes réponses est repliable : touche son titre pour l’ouvrir ou le fermer. La semaine va du lundi au dimanche, et les réponses se clôturent le jeudi à 14 h.',
  },
  {
    icon: '🍽️',
    title: 'Les plats se choisissent dans Recettes Ensemble',
    body: 'Depuis la séparation des sites, les menus de la semaine s’écrivent dans Recettes Ensemble, onglet « Menu de la famille » : l’administrateur saisit un plat par repas, avec les semaines types et les idées « que cuisiner ce soir ». Ici, tu vois les plats en lecture seule dans le récapitulatif et l’impression, et le partage WhatsApp/SMS du menu se fait aussi depuis Recettes Ensemble. Les deux sites partagent le même compte et les mêmes données.',
  },
  {
    icon: '🛒',
    title: 'Courses et stock',
    body: 'Le bouton « 🛒 Courses & stock » en haut du sondage ouvre la liste de courses partagée : chacun coche ce qu’il achète, ajoute un article à la main et voit le stock de la maison avec les dates de péremption. Les dépenses de la semaine et leur total s’y notent aussi.',
  },
  {
    icon: '👨‍👩‍👧',
    title: 'L’onglet Famille en deux volets',
    body: '« Ma famille » regroupe le nom du foyer (modifiable par l’admin), les membres avec leur rôle en clair et leurs allergies, les invitations et la gestion des membres. « Mon compte » rassemble ton profil, tes préférences alimentaires, les notifications, le changement de mot de passe, les données et la zone sensible (quitter la famille, supprimer le compte).',
  },
  {
    icon: '🗓️',
    title: 'Le calendrier familial',
    body: 'L’onglet Calendrier garde les événements de la famille (anniversaires, sorties, repas spéciaux) : ils s’affichent dans le planning et rappellent de compter les invités.',
  },
  {
    icon: '🕘',
    title: 'Retrouve tes semaines dans l’Historique',
    body: 'Dans l’onglet Historique, chaque semaine s’affiche en tableau, avec la date précise de chaque jour, les plats et qui mange, pour prévoir les proportions. Tu peux noter chaque repas (avis ★ et petit commentaire) et exporter l’historique en CSV ou PDF. Les semaines à venir apparaissent dès que quelqu’un y répond au sondage. Clique sur le titre d’une semaine pour déplier ou replier son tableau.',
  },
  {
    icon: '🧠',
    title: 'La carte mentale du site',
    body: 'Clique sur « 🍽️ Repas Ensemble » à gauche de la barre d’onglets : le logo s’affiche en grand, avec une carte mentale qui résume le site, ses partenaires et ses remerciements.',
  },
  {
    icon: '🤫',
    title: 'Les fonctions cachées, pour les curieux',
    body: 'Le dimanche soir après 18 h, un message secret apparaît sous le sondage. Sur la carte mentale, clique 2 fois sur « Retour au sondage » pour le mode nuit étoilé, clique sur le logo central pour le mot de la famille, et découvre en bas le compteur de repas ensemble et les badges de ta famille.',
  },
  {
    icon: '📖',
    title: 'Recettes Ensemble, le site compagnon',
    body: 'Le bouton « 📖 Recettes » à côté du logo, ou « Ouvrir Recettes Ensemble » dans Mon compte, ouvre le site compagnon : recettes personnelles, planning de menus, stock et liste de courses, avec le même compte. L’équilibre des menus en kcal et kJ s’y gère aussi, avec les étiquettes de chaque recette.',
  },
];

const QUICK_LINKS = [
  { label: 'Sondage', path: '/' },
  { label: 'Calendrier', path: '/calendar' },
  { label: 'Historique', path: '/history' },
  { label: 'Famille', path: '/explore' },
  { label: 'Courses & stock', path: '/courses' },
  { label: 'Préférences', path: '/preferences' },
];

export default function AideScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <View style={styles.heroBadge}>
            <Text style={styles.heroEmoji}>🍽️</Text>
          </View>
          <Text style={styles.title}>Comment utiliser Repas Ensemble</Text>
          <Text style={styles.intro}>
            Organise les repas de ta famille : chacun dit quand il est là,
            vous choisissez les menus ensemble, et la liste de courses se
            prépare toute seule.
          </Text>
        </View>

        <View style={styles.quickLinks}>
          {QUICK_LINKS.map(link => (
            <Pressable
              key={link.path}
              style={styles.quickLink}
              onPress={() => router.push(link.path as never)}
            >
              <Text style={styles.quickLinkText}>{link.label}</Text>
            </Pressable>
          ))}
        </View>

        {SECTIONS.map((section, index) => (
          <View key={section.title} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepNumber}>{index + 1}</Text>
              </View>
              <View style={styles.cardTitleWrap}>
                <Text style={styles.cardIcon}>{section.icon}</Text>
                <Text style={styles.cardTitle}>{section.title}</Text>
              </View>
            </View>
            <Text style={styles.cardBody}>{section.body}</Text>
          </View>
        ))}

        <View style={styles.contactCard}>
          <Text style={styles.contactEmoji}>💬</Text>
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
          <Text style={styles.buttonText}>← Retour à l’accueil</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  content: { padding: 22, maxWidth: 760, width: '100%', alignSelf: 'center' },
  hero: { alignItems: 'center', marginBottom: 20 },
  heroBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  heroEmoji: { fontSize: 34 },
  title: {
    color: '#B45309',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  intro: {
    color: '#57534E',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  quickLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    marginBottom: 22,
  },
  quickLink: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E7E5E4',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  quickLinkText: { color: '#57534E', fontSize: 13, fontWeight: '700' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 16,
    marginBottom: 12,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#B45309',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumber: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  cardTitleWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardIcon: { fontSize: 18 },
  cardTitle: { color: '#24352B', fontSize: 16, fontWeight: '800', flex: 1 },
  cardBody: {
    color: '#57534E',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },
  contactCard: {
    backgroundColor: '#B45309',
    borderRadius: 16,
    padding: 18,
    marginTop: 6,
    marginBottom: 16,
    alignItems: 'center',
  },
  contactEmoji: { fontSize: 26, marginBottom: 6 },
  contactTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', marginBottom: 6 },
  contactBody: {
    color: '#FFF7ED',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  legalLink: { alignSelf: 'center', marginBottom: 14, padding: 8 },
  legalLinkText: {
    color: '#78847B',
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  button: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 13,
    padding: 16,
    alignItems: 'center',
    marginBottom: 24,
  },
  buttonText: { color: '#B45309', fontSize: 15, fontWeight: '800' },
});
