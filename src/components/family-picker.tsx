import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FoodAnimation } from '@/components/food-animation';
import {
  FamilyMember,
  FamilyMembership,
} from '@/contexts/UserContext';

const AVATAR_COLORS = [
  '#DB2777', '#2563EB', '#059669', '#D97706',
  '#7C3AED', '#DC2626', '#0891B2', '#65A30D',
];

function avatarColor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1)
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function roleLabel(member: FamilyMember) {
  if (member.role === 'admin') return 'Administrateur';
  if (member.accessRole === 'invite') return 'Invité (lecture seule)';
  return 'Membre';
}

export function FamilyPicker({
  currentMember,
  memberships,
  onSelect,
}: {
  currentMember: FamilyMember | null;
  memberships: FamilyMembership[];
  onSelect: (familyId: string) => void;
}) {
  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <FoodAnimation />
      <Text style={styles.title}>Choisis ta famille</Text>
      <Text style={styles.subtitle}>
        Ton compte appartient à plusieurs familles. Sélectionne celle dont
        tu veux voir le planning.
      </Text>

      <View style={styles.card}>
        {memberships.map(membership => {
          const active =
            membership.member.familyId === currentMember?.familyId;
          return (
            <Pressable
              key={membership.member.familyId}
              style={[styles.familyButton, active && styles.familyButtonActive]}
              onPress={() => onSelect(membership.member.familyId)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <View
                style={[
                  styles.avatar,
                  { backgroundColor: avatarColor(membership.member.id) },
                ]}
              >
                <Text style={styles.avatarText}>
                  {membership.familyName.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.familyInfo}>
                <Text style={styles.familyName}>{membership.familyName}</Text>
                <Text style={styles.familyMeta}>
                  {roleLabel(membership.member)}
                  {membership.member.name
                    ? ` · ${membership.member.name}`
                    : ''}
                  {active ? ' · famille actuelle' : ''}
                </Text>
              </View>
              {active ? <Text style={styles.check}>✓</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: 'transparent',
    padding: 22,
    justifyContent: 'center',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 520,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#24352B',
    textAlign: 'center',
  },
  subtitle: {
    color: '#78847B',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 22,
    lineHeight: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: '#EFE0C8',
  },
  familyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  familyButtonActive: {
    backgroundColor: '#FDF3E0',
    borderColor: '#F0CC8E',
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  familyInfo: {
    flex: 1,
  },
  familyName: {
    color: '#24352B',
    fontSize: 16,
    fontWeight: '800',
  },
  familyMeta: {
    color: '#78847B',
    fontSize: 12,
    marginTop: 2,
  },
  check: {
    color: '#B45309',
    fontSize: 18,
    fontWeight: '800',
  },
});
