import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AuthStackParamList } from '../../navigation/types';
import PrimaryButton from '../../components/PrimaryButton';

type Props = NativeStackScreenProps<AuthStackParamList, 'Landing'>;

const SCHEDULE = [
  { term: 'Aisle width (main)', value: 'RA 9514 · min. 1.10m' },
  { term: 'Exit door width', value: 'RIRR 2019 · min. 0.915m' },
  { term: 'Travel distance to exit', value: 'max. 45m (sprinklered)' },
  { term: 'Occupant load factor', value: 'by occupancy class' },
];

const STAGES = [
  { title: 'Capture', body: 'Photograph a venue’s four corners on the web app to generate a scaled floor plan.' },
  { title: 'Place', body: 'Drag tables, booths and stages onto the plan — web only.' },
  { title: 'Check', body: 'Every violation of RA 9514 is flagged on the spot that caused it, viewable right here.' },
  { title: 'Export', body: 'Download a BFP-ready compliance audit — web only.' },
];

export default function LandingScreen({ navigation }: Props) {
  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['top', 'bottom']}>
      <ScrollView className="flex-1 px-5" contentContainerStyle={{ paddingBottom: 32 }}>
        <View className="mt-6 mb-8">
          <Text className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-venflo-blue">
            VenFlo Mobile
          </Text>
          <Text className="mt-2 text-[26px] font-bold leading-tight text-venflo-text">
            Your floor plans, safety scores and simulations — on site.
          </Text>
          <Text className="mt-3 text-[14px] leading-relaxed text-venflo-text-soft">
            Review the layouts and compliance checks built on the web app from anywhere in the
            venue. Every reading here comes from the same fire-code engine RA 9514 / RIRR 2019
            defines.
          </Text>
        </View>

        <View className="mb-8 rounded-xl border border-venflo-border bg-white p-4">
          <Text className="mb-3 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
            Governing code
          </Text>
          {SCHEDULE.map((row) => (
            <View key={row.term} className="mb-2 flex-row justify-between">
              <Text className="flex-1 text-[12.5px] text-venflo-text-soft">{row.term}</Text>
              <Text className="text-[12.5px] font-semibold text-venflo-text">{row.value}</Text>
            </View>
          ))}
        </View>

        <View className="mb-8">
          {STAGES.map((s, i) => (
            <View key={s.title} className="mb-3 flex-row gap-3">
              <View className="h-7 w-7 items-center justify-center rounded-full bg-venflo-navy-tint">
                <Text className="text-[12px] font-bold text-venflo-blue">{i + 1}</Text>
              </View>
              <View className="flex-1">
                <Text className="text-[13.5px] font-bold text-venflo-text">{s.title}</Text>
                <Text className="mt-0.5 text-[12.5px] leading-relaxed text-venflo-text-soft">{s.body}</Text>
              </View>
            </View>
          ))}
        </View>

        <PrimaryButton label="Create your account" onPress={() => navigation.navigate('Register')} />
        <View className="h-3" />
        <PrimaryButton label="Log in" variant="secondary" onPress={() => navigation.navigate('Login')} />
      </ScrollView>
    </SafeAreaView>
  );
}
