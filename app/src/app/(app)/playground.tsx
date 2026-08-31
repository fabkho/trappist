import { View, Text } from 'react-native'
import { MotiView } from 'moti'
import { Avatar } from '@/components/Avatar'
import { strings } from '@/strings'
import { colors, duration, easing, space, type } from '@/theme'

const t = strings.playground

const people = [
  { id: 'a1', name: 'Lena Meyer' }, { id: 'b2', name: 'Mia Schulz' }, { id: 'c3', name: 'Anna Koch' },
  { id: 'd4', name: 'Sara Wolf' }, { id: 'e5', name: 'Nina Braun' },
]

/** Motion playground — exercises Settle, Drop (staggered) and Pop. Replace with the real welcome screen. */
export default function Playground() {
  return (
    <View style={{ flex: 1, padding: space.screen, justifyContent: 'center', gap: space.lg }}>
      <MotiView from={{ opacity: 0, translateY: 12 }} animate={{ opacity: 1, translateY: 0 }}
        transition={{ type: 'timing', duration: duration.standard, easing: easing.outQuint }}>
        <Text style={[type.display, { color: colors.ink }]}>{t.title}</Text>
        <Text style={[type.body, { color: colors.inkMuted, marginTop: space.sm }]}>{t.caption}</Text>
      </MotiView>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {people.map((p, i) => (
          <MotiView key={p.id} from={{ opacity: 0, translateY: -12 }} animate={{ opacity: 1, translateY: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22, delay: i * 40 }}>
            <Avatar id={p.id} name={p.name} size="lg" own={i === 0} onPress={() => {}} />
          </MotiView>
        ))}
      </View>
    </View>
  )
}
