import LottieView from 'lottie-react-native';
import { StyleSheet, View } from 'react-native';

const foodAnimation = require('@/assets/lottie/food.json');

export function FoodAnimation({ size = 150 }: { size?: number }) {
  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <LottieView
        source={foodAnimation}
        autoPlay
        loop
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'center',
    marginBottom: 8,
  },
});
