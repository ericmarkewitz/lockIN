import { useState } from 'react';
import { ScrollView } from 'react-native';

import { KeyboardAvoider, keyboardScrollProps } from '@/components/KeyboardAvoider';
import { useEdgeScroll } from '@/hooks/useEdgeScroll';
import { useTheme } from '@/theme';
import { WorkoutView } from './WorkoutView';

export function DayScreen({ date }: { date: string }) {
  const t = useTheme();
  // Dragging an exercise card must not scroll the day under the finger.
  const [dragging, setDragging] = useState(false);
  // Holding a card near the top or bottom scrolls the day for it instead.
  const { scrollProps, edgeScroll } = useEdgeScroll();
  return (
    <KeyboardAvoider>
      <ScrollView
        testID="day-scroll"
        {...keyboardScrollProps}
        {...scrollProps}
        scrollEnabled={!dragging}
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: t.bg }}
        contentContainerStyle={{ padding: 16 }}
      >
        <WorkoutView date={date} onDragChange={setDragging} edgeScroll={edgeScroll} />
      </ScrollView>
    </KeyboardAvoider>
  );
}
