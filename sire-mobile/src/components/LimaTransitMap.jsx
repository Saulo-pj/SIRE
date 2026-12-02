import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { LIMA_LINES, LIMA_STATIONS } from '../data/limaRoutes';

export default function LimaTransitMap({ originId, destinationId, onSelectStation }) {
  return (
    <View style={styles.map}>
      <Svg viewBox="0 0 360 425" width="100%" height="100%">
        <Line x1="20" y1="410" x2="340" y2="20" stroke="#E8F0E8" strokeWidth="30" />
        <Line x1="15" y1="220" x2="345" y2="220" stroke="#F0F4EF" strokeWidth="24" />
        {LIMA_LINES.map(line => (
          <Polyline
            key={line.id}
            points={line.stops.map(id => {
              const station = LIMA_STATIONS.find(item => item.id === id);
              return `${station.x},${station.y}`;
            }).join(' ')}
            fill="none"
            stroke={line.color}
            strokeWidth={line.id === 'linea1' ? 5 : 3}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.78}
          />
        ))}
        {LIMA_STATIONS.map(station => {
          const selected = station.id === originId || station.id === destinationId;
          return (
            <React.Fragment key={station.id}>
              <Circle
                cx={station.x}
                cy={station.y}
                r={selected ? 8 : 5}
                fill={station.id === originId ? '#009900' : station.id === destinationId ? '#E28C21' : '#FFF'}
                stroke={selected ? '#FFF' : '#55765B'}
                strokeWidth={selected ? 2 : 1.5}
                onPress={() => onSelectStation(station)}
              />
              <SvgText x={station.x + 7} y={station.y - 7} fontSize="7" fill="#435B47">{station.name}</SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  map: {
    height: 245,
    overflow: 'hidden',
    borderRadius: 19,
    backgroundColor: '#F6FAF5',
    borderWidth: 1,
    borderColor: '#E5EEE4',
    marginTop: 12,
  },
});
