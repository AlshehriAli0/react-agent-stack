import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import { scheduleOnRN } from "react-native-worklets";
import TurboImage from "react-native-turbo-image";
import type { HeroRect } from "@/modules/hero-transition";

interface ProductCardProps {
  id: number;
  thumbnail: string;
  resize: number;
  style: StyleProp<ViewStyle>;
  imageStyle: StyleProp<ViewStyle>;
  children?: ReactNode;
}

export function ProductCard({ id, thumbnail, resize, style, imageStyle, children }: ProductCardProps) {
  const router = useRouter();
  const pressed = useSharedValue(0);

  const openProduct = (origin: HeroRect) => {
    router.push({
      pathname: "/product/[id]",
      params: {
        id: String(id),
        thumbnail,
        ox: String(origin.x),
        oy: String(origin.y),
        ow: String(origin.width),
        oh: String(origin.height),
      },
    });
  };

  const tap = Gesture.Tap()
    .onBegin(() => {
      pressed.set(withTiming(1, { duration: 80 }));
    })
    .onFinalize(() => {
      pressed.set(withTiming(0, { duration: 120 }));
    })
    .onEnd(e => {
      scheduleOnRN(openProduct, {
        x: e.absoluteX - resize / 2,
        y: e.absoluteY - resize / 2,
        width: resize,
        height: resize,
      });
    });

  const cardAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pressed.get(), [0, 1], [1, 0.97], Extrapolation.CLAMP) }],
  }));

  return (
    <GestureDetector gesture={tap}>
      <Animated.View style={[style, cardAnimatedStyle]}>
        <Animated.View style={imageStyle}>
          <TurboImage
            source={{ uri: thumbnail }}
            resize={resize}
            cachePolicy="dataCache"
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
