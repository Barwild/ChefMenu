import React, { useState } from 'react';
import {
  Image,
  ImageSourcePropType,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, shadows } from '../theme/tokens';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const LOGO_SOURCE: ImageSourcePropType = require('../../assets/logo.png');

interface AppLogoProps {
  size?: number;
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const AppLogo: React.FC<AppLogoProps> = ({
  size = 40,
  elevated = false,
  style,
}) => {
  const [imageFailed, setImageFailed] = useState(false);
  const borderRadius = Math.round(size * 0.28);

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius,
        },
        elevated && shadows.level2,
        style,
      ]}
      accessibilityRole="image"
      accessibilityLabel="Logo de ChefMenu Irlanda"
    >
      {imageFailed ? (
        <View
          style={[
            styles.fallback,
            { width: size, height: size, borderRadius },
          ]}
        >
          <Ionicons
            name="leaf"
            size={Math.round(size * 0.54)}
            color={colors.onPrimary}
          />
        </View>
      ) : (
        <Image
          source={LOGO_SOURCE}
          style={{ width: size, height: size, borderRadius }}
          resizeMode="cover"
          onError={() => setImageFailed(true)}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: 'rgba(0, 106, 96, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallback: {
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
