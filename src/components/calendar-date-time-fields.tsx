import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { unstable_createElement } from 'react-native-web';
import { addMinutesToTime } from '@/lib/calendar';
import type { CalendarDateTimeFieldsProps } from './calendar-date-time-fields.types';

export default function CalendarDateTimeFields({
  date,
  onChangeDate,
  startTime,
  onChangeStartTime,
  endTime,
  onChangeEndTime,
}: CalendarDateTimeFieldsProps) {
  return (
    <View>
      <Text style={styles.label}>Date</Text>
      {Platform.OS === 'web' ? (
        unstable_createElement('input', {
          type: 'date',
          value: date,
          onChange: (event: { target: { value: string } }) =>
            onChangeDate(event.target.value),
          'aria-label': 'Date de l’événement',
          style: {
            display: 'block',
            width: '100%',
            boxSizing: 'border-box',
            minHeight: 48,
            backgroundColor: '#F7F8F4',
            borderRadius: 12,
            border: '1px solid #D5EDF1',
            padding: '9px 13px',
            color: '#24352B',
            fontSize: 15,
            fontFamily: 'inherit',
          },
        })
      ) : (
        <TextInput
          accessibilityLabel="Date de l’événement"
          style={styles.input}
          value={date}
          onChangeText={onChangeDate}
          placeholder="AAAA-MM-JJ"
          autoCapitalize="none"
        />
      )}
      <Text style={styles.label}>Heure · format HH:MM</Text>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel="Heure de début"
          style={[styles.input, styles.timeInput]}
          value={startTime}
          onChangeText={onChangeStartTime}
          placeholder="09:00"
          keyboardType="numbers-and-punctuation"
        />
        {endTime ? (
          <>
            <TextInput
              accessibilityLabel="Heure de fin"
              style={[styles.input, styles.timeInput]}
              value={endTime}
              onChangeText={value => onChangeEndTime(value || null)}
              placeholder="10:00"
              keyboardType="numbers-and-punctuation"
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => onChangeEndTime(null)}
              style={styles.removeButton}
            >
              <Text style={styles.removeText}>×</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              onChangeEndTime(addMinutesToTime(startTime, 60))
            }
            style={[styles.input, styles.addEndButton]}
          >
            <Text style={styles.addEndText}>+ Fin</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: '#4E6B70', fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 6 },
  input: {
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: '#F7F8F4',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D5EDF1',
    paddingHorizontal: 13,
    paddingVertical: 9,
    color: '#24352B',
    fontSize: 15,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeInput: { flex: 1 },
  removeButton: { paddingHorizontal: 8, paddingVertical: 10 },
  removeText: { color: '#D64541', fontSize: 22, fontWeight: '700' },
  addEndButton: { flex: 1, alignItems: 'center' },
  addEndText: { color: '#0F766E', fontWeight: '700' },
});
