export type CalendarDateTimeFieldsProps = {
  date: string;
  onChangeDate: (date: string) => void;
  startTime: string;
  onChangeStartTime: (time: string) => void;
  endTime: string | null;
  onChangeEndTime: (time: string | null) => void;
};
