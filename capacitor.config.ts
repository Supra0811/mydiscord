import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.meudiscord.app',
  appName: 'Meu Discord',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
