import { StyleSheet, Text, View } from 'react-native';
import { ui } from '@/features/ui';
import {
  formatDistance,
  formatDuration,
  type TripSummary,
} from './trip-summary';

export function TripSummaryCard({ summary }: { summary: TripSummary }) {
  const bar_modes = summary.mode_totals.filter((item) => item.distance_km > 0);
  const bar_total = bar_modes.reduce((sum, item) => sum + item.distance_km, 0);

  return (
    <View style={[ui.card, { padding: 14, gap: 10 }]}>
      <View style={styles.stats_row}>
        <View style={styles.stat_box}>
          <Text style={styles.stat_value}>{formatDistance(summary.total_distance_km)}</Text>
          <Text style={ui.small}>Distance</Text>
        </View>
        <View style={styles.stat_divider} />
        <View style={styles.stat_box}>
          <Text style={styles.stat_value}>{formatDuration(summary.total_duration_ms)}</Text>
          <Text style={ui.small}>Duration</Text>
        </View>
        <View style={styles.stat_divider} />
        <View style={styles.stat_box}>
          <Text style={styles.stat_value}>{summary.media_count}</Text>
          <Text style={ui.small}>{summary.media_count === 1 ? 'Memory' : 'Memories'}</Text>
        </View>
      </View>

      {/*{bar_modes.length > 0 && bar_total > 0 && (
        <View style={styles.mode_bar}>
          {bar_modes.map((item) => (
            <View
              key={item.mode}
              style={{
                flex: Math.max(0.06, item.distance_km / bar_total),
                backgroundColor: item.color,
              }}
            />
          ))}
        </View>
      )}*/}

      {/*{summary.mode_totals.length > 0 && (
        <View style={styles.chip_wrap}>
          {summary.mode_totals.map((item) => (
            <View key={item.mode} style={styles.mode_chip}>
              <View style={[styles.mode_dot, { backgroundColor: item.color }]} />
              <Text style={styles.mode_chip_text}>
                {item.icon} {item.label} · {formatDistance(item.distance_km)}
              </Text>
            </View>
          ))}
        </View>
      )}

      {summary.geotagged_count < 2 && (
        <Text style={ui.small}>
          Add at least 2 geotagged memories or track points to see distance and travel speed breakdown.
        </Text>
      )}*/}
    </View>
  );
}

const styles = StyleSheet.create({
  stats_row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stat_box: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  stat_divider: {
    width: 1,
    height: 28,
    backgroundColor: '#e7e1d5',
  },
  stat_value: {
    fontFamily: 'Nunito',
    fontSize: 18,
    fontWeight: '900',
    color: '#211644',
  },
  mode_bar: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 2,
    backgroundColor: '#f3f1ea',
  },
  chip_wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  mode_chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#f3f1ea',
  },
  mode_dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  mode_chip_text: {
    fontFamily: 'Nunito',
    fontSize: 11,
    fontWeight: '800',
    color: '#211644',
  },
});
