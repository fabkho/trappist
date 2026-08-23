import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useFonts, Newsreader_500Medium, Newsreader_500Medium_Italic, Newsreader_600SemiBold } from '@expo-google-fonts/newsreader'
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold } from '@expo-google-fonts/manrope'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { colors } from '@/theme'

export default function RootLayout() {
  const [loaded] = useFonts({
    Newsreader_500Medium, Newsreader_500Medium_Italic, Newsreader_600SemiBold,
    Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold,
  })
  if (!loaded) return null
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.surface }}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }} />
    </GestureHandlerRootView>
  )
}
