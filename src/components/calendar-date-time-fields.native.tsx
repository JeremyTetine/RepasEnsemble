import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import {
  addMinutesToTime,
  formatDateKey,
  parseCalendarDateTime,
} from '@/lib/calendar';
import type { CalendarDateTimeFieldsProps } from './calendar-date-time-fields.types';

type PickerTarget = 'date' | 'startTime' | 'endTime';

export default function CalendarDateTimeFields({
  date,
  onChangeDate,
  startTime,
  onChangeStartTime,
  endTime,
  onChangeEndTime,
}: CalendarDateTimeFieldsProps) {
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);

  function getPickerValue(target: PickerTarget) {
    if (target === 'date') return parseCalendarDateTime(date, startTime);
    if (target === 'startTime') return parseCalendarDateTime(date, startTime);
    return parseCalendarDateTime(
      date,
      endTime || addMinutesToTime(startTime, 60)
    );
  }

  function handleValueChange(target: PickerTarget, selectedDate: Date) {
    if (target === 'date') {
      onChangeDate(formatDateKey(selectedDate));
    } else {
      const time = `${String(selectedDate.getHours()).padStart(2, '0')}:${String(
        selectedDate.getMinutes()
      ).padStart(2, '0')}`;
      if (target === 'startTime') onChangeStartTime(time);
      else onChangeEndTime(time);
    }
    setPickerTarget(null);
  }

  return (
    <View>
      <Text style={styles.label}>Date</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => setPickerTarget('date')}
        style={styles.field}
      >
        <Text style={styles.fieldText}>
          {parseCalendarDateTime(date).toLocaleDateString('fr-FR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </Text>
      </Pressable>

      <Text style={styles.label}>Heure</Text>
      <View style={styles.timeRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setPickerTarget('startTime')}
          style={[styles.field, styles.timeField]}
        >
          <Text style={styles.fieldCaption}>Début</Text>
          <Text style={styles.fieldText}>{startTime}</Text>
        </Pressable>
        {endTime ? (
          <View style={[styles.timeField, styles.endField]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPickerTarget('endTime')}
              style={styles.endTimeButton}
            >
              <Text style={styles.fieldCaption}>Fin</Text>
              <Text style={styles.fieldText}>{endTime}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retirer l’heure de fin"
              onPress={() => onChangeEndTime(null)}
              style={styles.removeEndButton}
            >
              <Text style={styles.removeEndText}>×</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onChangeEndTime(addMinutesToTime(startTime, 60));
              setPickerTarget('endTime');
            }}
            style={[styles.field, styles.timeField, styles.addEndField]}
          >
            <Text style={styles.addEndText}>+ Ajouter une fin</Text>
          </Pressable>
        )}
      </View>

      {pickerTarget ? (
        <DateTimePicker
          value={getPickerValue(pickerTarget)}
          mode={pickerTarget === 'date' ? 'date' : 'time'}
          display={Platform.OS === 'ios' ? 'compact' : 'default'}
          presentation={Platform.OS === 'android' ? 'dialog' : undefined}
          locale="fr_FR"
          is24Hour
          accentColor="#315B45"
          onValueChange={(_event, selectedDate) => {
            if (selectedDate) handleValueChange(pickerTarget, selectedDate);
          }}
          onDismiss={() => setPickerTarget(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: '#526B59', fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 6 },
  field: {
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: '#F7F8F4',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E1E8E0',
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  fieldText: { color: '#263D32', fontSize: 15, fontWeight: '600' },
  fieldCaption: { color: '#78847B', fontSize: 11, marginBottom: 3 },
  timeRow: { flexDirection: 'row', gap: 10 },
  timeField: { flex: 1 },
  endField: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7F8F4',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E1E8E0',
    paddingLeft: 13,
  },
  endTimeButton: { flex: 1, justifyContent: 'center', minHeight: 46 },
  removeEndButton: { paddingHorizontal: 12, paddingVertical: 10 },
  removeEndText: { color: '#B45D54', fontSize: 22, fontWeight: '700' },
  addEndField: { alignItems: 'center' },
  addEndText: { color: '#315B45', fontWeight: '700' },
});
