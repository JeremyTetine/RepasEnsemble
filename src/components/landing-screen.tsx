import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { FoodAnimation } from '@/components/food-animation';
import { InstallPrompt } from '@/components/install-prompt';

const BENEFITS = [
  {
    emoji: '✅',
    title: 'Présences en 1 tap',
    text: 'Chaque membre dit qui mange, quand, et combien d’invités — sans compte pour les invités.',
    bg: '#E4F3EA',
    border: '#B4DCC3',
    color: '#2E7D5B',
  },
  {
    emoji: '🍽️',
    title: 'Menus choisis ensemble',
    text: 'Le planning de la semaine se remplit en famille, et le menu du jour est partagé en un geste.',
    bg: '#E2EFFE',
    border: '#B4CFF2',
    color: '#2F6391',
  },
  {
    emoji: '🛒',
    title: 'Courses automatiques',
    text: 'La liste de courses se construit toute seule à partir des menus choisis.',
    bg: '#FFF1D6',
    border: '#F0CC8E',
    color: '#A05E0B',
  },
];

export function LandingScreen({
  onCreate,
  onLogin,
}: {
  onCreate: () => void;
  onLogin: () => void;
}) {
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <LinearGradient
        colors={['#FFF8E6', '#FFE3B8', '#FFCB8F']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <FoodAnimation size={110} />

        <View style={styles.hero}>
          <Image
            source={require('@/assets/images/food/home-meal.jpg')}
            style={styles.heroImage}
            contentFit="cover"
            transition={200}
          />
          <LinearGradient
            colors={['rgba(36,53,43,0.15)', 'rgba(36,53,43,0.72)']}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.heroText}>
            <Text style={styles.heroTitle}>Qui mange à la maison{`\n`}cette semaine ?</Text>
            <Text style={styles.heroSubtitle}>
              Répondez en 30 secondes, partagez le menu, et la liste de
              courses se fait toute seule.
            </Text>
          </View>
        </View>

        <View style={styles.benefits}>
          {BENEFITS.map(benefit => (
            <View
              key={benefit.title}
              style={[styles.benefitCard, { backgroundColor: benefit.bg, borderColor: benefit.border }]}
            >
              <Text style={styles.benefitEmoji}>{benefit.emoji}</Text>
              <View style={styles.benefitBody}>
                <Text style={[styles.benefitTitle, { color: benefit.color }]}>
                  {benefit.title}
                </Text>
                <Text style={styles.benefitText}>{benefit.text}</Text>
              </View>
            </View>
          ))}
        </View>

        <Pressable style={styles.ctaShadow} onPress={onCreate}>
          <LinearGradient
            colors={['#F6A21E', '#D97706']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cta}
          >
            <Text style={styles.ctaText}>Créer le planning de ma famille</Text>
          </LinearGradient>
        </Pressable>

        <Pressable onPress={onLogin} style={styles.loginLink}>
          <Text style={styles.loginLinkText}>J’ai déjà un compte — me connecter</Text>
        </Pressable>

        <View style={styles.footerLinks}>
          <Pressable onPress={() => router.push('/poll/new' as never)}>
            <Text style={styles.footerLink}>📊 Sondage express sans compte</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/aide' as never)}>
            <Text style={styles.footerLink}>📖 Comment ça marche ?</Text>
          </Pressable>
        </View>

        <InstallPrompt />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  content: { padding: 20, paddingBottom: 40, gap: 18 },
  hero: {
    borderRadius: 22,
    overflow: 'hidden',
    height: 240,
    justifyContent: 'flex-end',
  },
  heroImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  heroText: { padding: 20 },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
    lineHeight: 32,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 6,
  },
  heroSubtitle: {
    color: '#FFF7EA',
    fontSize: 14,
    marginTop: 8,
    lineHeight: 20,
    textShadowColor: 'rgba(0,0,0,0.3)',
    textShadowRadius: 4,
  },
  benefits: { gap: 12 },
  benefitCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  benefitEmoji: { fontSize: 24 },
  benefitBody: { flex: 1, gap: 3 },
  benefitTitle: { fontSize: 15, fontWeight: '800' },
  benefitText: { fontSize: 13, color: '#4B5563', lineHeight: 18 },
  ctaShadow: {
    borderRadius: 16,
    shadowColor: '#D97706',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  cta: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
  },
  ctaText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  loginLink: { alignItems: 'center', paddingVertical: 6 },
  loginLinkText: { color: '#7C2D12', fontSize: 14, fontWeight: '600' },
  footerLinks: { alignItems: 'center', gap: 10, marginTop: 6 },
  footerLink: { color: '#92400E', fontSize: 13, fontWeight: '600' },
});
