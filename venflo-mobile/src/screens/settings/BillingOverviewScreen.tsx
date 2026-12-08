import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import { billingApi } from '../../api/endpoints';
import type { BillingUsageSummary, PaymentTransactionOut, SubscriptionOut } from '../../api/types';
import AppText from '../../components/AppText';
import PrimaryButton from '../../components/PrimaryButton';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { setUserTier } from '../../store/authSlice';
import type { SettingsStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeProvider';

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  paid: { bg: '#E6F8EF', text: '#0E7A45' },
  pending: { bg: '#FFF7E6', text: '#9A5B00' },
  failed: { bg: '#FDECEC', text: '#B42318' },
  cancelled: { bg: '#F1F3F9', text: '#4E5A78' },
};

function formatPeso(centavos: number) {
  return `₱${((Number(centavos) || 0) / 100).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function BillingOverviewScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<SettingsStackParamList>>();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const projects = useAppSelector((state) => state.projects?.projects || []);
  const { palette } = useTheme();

  const [sandbox, setSandbox] = useState(true);
  const [subscription, setSubscription] = useState<SubscriptionOut | null>(null);
  const [transactions, setTransactions] = useState<PaymentTransactionOut[]>([]);
  const [usage, setUsage] = useState<BillingUsageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await billingApi.getStatus();
      setSandbox(Boolean(res.sandbox));
      setSubscription(res.subscription);
      setTransactions(res.transactions || []);
      setUsage(res.usage ?? null);
      if (res.tier === 'free' || res.tier === 'premium') {
        dispatch(setUserTier(res.tier));
      }
    } catch (err) {
      setError((err as Error).message || 'Unable to load billing status.');
    } finally {
      setLoading(false);
    }
  }, [dispatch]);

  useFocusEffect(
    useCallback(() => {
      void loadStatus();
    }, [loadStatus])
  );

  const handleCancelRenewal = async () => {
    setCancelling(true);
    setError(null);
    try {
      const res = await billingApi.cancelSubscription(false);
      if (res.tier === 'free' || res.tier === 'premium') {
        dispatch(setUserTier(res.tier));
      }
      await loadStatus();
    } catch (err) {
      setError((err as Error).message || 'Could not cancel renewal.');
    } finally {
      setCancelling(false);
    }
  };

  const isPremium = currentUser?.User_Tier === 'premium';
  const activeProjects = projects.filter((p) => p.Proj_Status !== 'archived').length;
  const planName = isPremium
    ? subscription?.Sub_Plan === 'premium_annual'
      ? 'Premium Annual'
      : 'Premium Monthly'
    : 'Free Tier';
  const planPrice = isPremium
    ? subscription?.Sub_Plan === 'premium_annual'
      ? '₱4,790 / year'
      : '₱499 / month'
    : '₱0 / forever';
  const latestPaidTx = transactions.find((t) => t.Pay_Status === 'paid') || transactions[0];
  const billingName =
    latestPaidTx?.Pay_Meta?.billing_name ||
    `${currentUser?.User_FirstName ?? ''} ${currentUser?.User_LastName ?? ''}`.trim() ||
    '—';
  const billingEmail = latestPaidTx?.Pay_Meta?.billing_email || currentUser?.User_Email || '—';
  const billingCompany = latestPaidTx?.Pay_Meta?.company || currentUser?.User_Company || 'Not specified';

  return (
    <ScrollView
      className="flex-1 bg-[#F3F5FA]"
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}
    >
      {error && (
        <View className="rounded-xl border border-[#F8C2C0] bg-[#FDECEC] p-3.5">
          <AppText style={{ color: '#B42318', fontSize: 13 }}>{error}</AppText>
        </View>
      )}

      {/* Current Plan Status */}
      <View className="rounded-2xl bg-white p-4 shadow-sm">
        <View className="flex-row items-center justify-between">
          <AppText variant="body-semibold" style={{ fontSize: 12, color: '#64748B', textTransform: 'uppercase' }}>
            Current Plan
          </AppText>
          <View className="flex-row items-center gap-2">
            {sandbox && (
              <View className="rounded-full bg-[#FFF7E6] px-2.5 py-0.5">
                <AppText variant="body-semibold" style={{ fontSize: 11, color: '#9A5B00' }}>
                  Sandbox
                </AppText>
              </View>
            )}
            <View
              className="rounded-full px-2.5 py-0.5"
              style={{ backgroundColor: isPremium ? '#DCFCE7' : '#E2E8F0' }}
            >
              <AppText
                variant="body-bold"
                style={{ fontSize: 11, color: isPremium ? '#166534' : '#334155' }}
              >
                {isPremium ? 'PREMIUM' : 'FREE'}
              </AppText>
            </View>
          </View>
        </View>

        <View className="mt-2 flex-row flex-wrap items-baseline gap-2">
          <AppText variant="display" style={{ fontSize: 20, color: '#0F172A' }}>
            {planName}
          </AppText>
          <AppText
            variant="body-semibold"
            style={{ fontSize: 13.5, color: isPremium ? '#9A5B00' : '#64748B' }}
          >
            ({planPrice})
          </AppText>
        </View>

        <AppText style={{ marginTop: 4, fontSize: 13, lineHeight: 19, color: '#475569' }}>
          {loading
            ? 'Checking subscription…'
            : isPremium && subscription
              ? `Period: ${formatDate(subscription.Sub_CurrentPeriodStart)} – ${formatDate(subscription.Sub_CurrentPeriodEnd)}${
                  subscription.Sub_CancelAtPeriodEnd ? ' (Cancels at period end)' : ''
                }`
              : isPremium
                ? 'Premium features are active on your account.'
                : `Using ${activeProjects} of 2 active project slots. Upgrade to unlock unlimited projects, AI capture, simulation, and PDF exports.`}
        </AppText>

        <View className="mt-4 gap-2.5">
          <PrimaryButton
            label={isPremium ? 'Change / Renew Plan' : 'Upgrade to Premium'}
            onPress={() => navigation.navigate('BillingCheckout')}
          />

          {isPremium && subscription && !subscription.Sub_CancelAtPeriodEnd && (
            <TouchableOpacity
              onPress={handleCancelRenewal}
              disabled={cancelling}
              className="items-center rounded-xl border border-[#DCE1EE] py-2.5"
            >
              <AppText variant="body-semibold" style={{ fontSize: 13, color: '#334155' }}>
                {cancelling ? 'Updating…' : 'Cancel Renewal'}
              </AppText>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Plan Entitlements & Gateway */}
      <View className="rounded-2xl bg-white p-4 shadow-sm">
        <AppText variant="body-bold" style={{ fontSize: 15, color: '#0F172A' }}>
          Plan Entitlements &amp; Gateway
        </AppText>

        <View className="mt-3 gap-2.5">
          <View className="flex-row items-center justify-between border-b border-[#EEF1F6] pb-2">
            <AppText style={{ fontSize: 13, color: '#64748B' }}>Active Projects</AppText>
            <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
              {isPremium ? 'Unlimited' : `${activeProjects} / 2 max`}
            </AppText>
          </View>
          <View className="flex-row items-center justify-between border-b border-[#EEF1F6] pb-2">
            <AppText style={{ fontSize: 13, color: '#64748B' }}>Floor Plan Viewer &amp; RA 9514 Checks</AppText>
            <View className="rounded-full bg-[#E6F8EF] px-2.5 py-0.5">
              <AppText variant="body-semibold" style={{ fontSize: 11, color: '#0E7A45' }}>
                Included
              </AppText>
            </View>
          </View>
          <View className="flex-row items-center justify-between border-b border-[#EEF1F6] pb-2">
            <AppText style={{ fontSize: 13, color: '#64748B' }}>AI Venue Capture &amp; Auto-Fix</AppText>
            {isPremium ? (
              <View className="rounded-full bg-[#E6F8EF] px-2.5 py-0.5">
                <AppText variant="body-semibold" style={{ fontSize: 11, color: '#0E7A45' }}>
                  Unlocked
                </AppText>
              </View>
            ) : (
              <AppText style={{ fontSize: 13, color: '#64748B' }}>Premium only</AppText>
            )}
          </View>
          <View className="flex-row items-center justify-between border-b border-[#EEF1F6] pb-2">
            <AppText style={{ fontSize: 13, color: '#64748B' }}>Crowd Simulation &amp; BFP PDF Export</AppText>
            {isPremium ? (
              <View className="rounded-full bg-[#E6F8EF] px-2.5 py-0.5">
                <AppText variant="body-semibold" style={{ fontSize: 11, color: '#0E7A45' }}>
                  Unlocked
                </AppText>
              </View>
            ) : (
              <AppText style={{ fontSize: 13, color: '#64748B' }}>Premium only</AppText>
            )}
          </View>
          <View className="flex-row items-center justify-between">
            <AppText style={{ fontSize: 13, color: '#64748B' }}>Payment Gateway</AppText>
            <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
              {sandbox ? 'Sandbox Preview' : 'Live'}
            </AppText>
          </View>
        </View>
      </View>

      {/* Billing Account */}
      <View className="rounded-2xl bg-white p-4 shadow-sm">
        <View className="flex-row items-center justify-between">
          <AppText variant="body-bold" style={{ fontSize: 15, color: '#0F172A' }}>
            Billing Account
          </AppText>
          <TouchableOpacity onPress={() => navigation.navigate('Profile')}>
            <AppText variant="body-semibold" style={{ fontSize: 12.5, color: palette.blue }}>
              Edit Profile
            </AppText>
          </TouchableOpacity>
        </View>

        <View className="mt-3 gap-2.5">
          <View className="flex-row justify-between border-b border-[#EEF1F6] pb-2">
            <AppText style={{ fontSize: 13, color: '#64748B' }}>Account Holder</AppText>
            <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
              {billingName}
            </AppText>
          </View>
          <View className="flex-row justify-between border-b border-[#EEF1F6] pb-2">
            <AppText style={{ fontSize: 13, color: '#64748B' }}>Receipt Email</AppText>
            <AppText style={{ fontSize: 13, color: '#0F172A' }}>{billingEmail}</AppText>
          </View>
          <View className="flex-row justify-between border-b border-[#EEF1F6] pb-2">
            <AppText style={{ fontSize: 13, color: '#64748B' }}>Company</AppText>
            <AppText style={{ fontSize: 13, color: '#0F172A' }}>{billingCompany}</AppText>
          </View>
          <View className="flex-row justify-between">
            <AppText style={{ fontSize: 13, color: '#64748B' }}>Last Payment Method</AppText>
            <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
              {latestPaidTx
                ? latestPaidTx.Pay_Meta?.credential_summary?.display || latestPaidTx.Pay_Method.toUpperCase()
                : 'None on file'}
            </AppText>
          </View>
        </View>
      </View>

      {/* Monthly Usage & Quotas (Premium) */}
      {isPremium && usage?.items?.length ? (
        <View className="rounded-2xl bg-white p-4 shadow-sm">
          <View className="flex-row items-center justify-between gap-2">
            <AppText variant="body-bold" style={{ fontSize: 15, color: '#0F172A' }}>
              Monthly Usage &amp; Quotas
            </AppText>
            <View className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5">
              <AppText variant="body-semibold" style={{ fontSize: 11, color: palette.blue }}>
                Resets {usage.reset_label}
              </AppText>
            </View>
          </View>
          <AppText style={{ marginTop: 4, fontSize: 12, color: '#64748B' }}>
            Limits reset on the 1st of each calendar month (no rollover).
          </AppText>
          <View className="mt-3 gap-3">
            {usage.items.map((item) => {
              const pct = item.limit > 0 ? Math.min(100, Math.round((item.used / item.limit) * 100)) : 0;
              const barColor = item.used >= item.limit ? '#DC2626' : pct >= 85 ? '#D97706' : palette.blue;
              return (
                <View key={item.key} className="rounded-xl border border-[#EEF1F6] bg-[#FAFBFD] p-3">
                  <View className="flex-row items-center justify-between gap-2">
                    <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
                      {item.label}
                    </AppText>
                    <AppText variant="mono" style={{ fontSize: 11.5, color: '#475569' }}>
                      {item.used.toLocaleString()} / {item.limit.toLocaleString()}
                    </AppText>
                  </View>
                  <View
                    style={{
                      marginTop: 8,
                      height: 7,
                      borderRadius: 999,
                      backgroundColor: '#E2E8F0',
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        height: '100%',
                        width: `${pct}%`,
                        borderRadius: 999,
                        backgroundColor: barColor,
                      }}
                    />
                  </View>
                  <AppText style={{ marginTop: 5, fontSize: 11, color: '#64748B' }}>
                    {item.remaining.toLocaleString()} {item.unit} remaining
                  </AppText>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Payment History */}
      <View className="rounded-2xl bg-white p-4 shadow-sm">
        <View className="flex-row items-center justify-between">
          <AppText variant="body-bold" style={{ fontSize: 15, color: '#0F172A' }}>
            Payment History
          </AppText>
          {loading && <ActivityIndicator size="small" color={palette.blue} />}
        </View>

        {transactions.length === 0 ? (
          <AppText style={{ marginTop: 10, fontSize: 13, color: '#64748B' }}>
            No payment transactions yet.
          </AppText>
        ) : (
          <View className="mt-3 gap-2.5">
            {transactions.map((tx) => {
              const badge = STATUS_COLORS[tx.Pay_Status] || STATUS_COLORS.cancelled;
              return (
                <View
                  key={tx.Pay_ID || tx.Pay_Reference}
                  className="rounded-xl border border-[#EEF1F6] bg-[#FAFBFD] p-3"
                >
                  <View className="flex-row items-center justify-between">
                    <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
                      {tx.Pay_Plan === 'premium_annual' ? 'Premium Annual' : 'Premium Monthly'}
                    </AppText>
                    <View className="rounded-full px-2 py-0.5" style={{ backgroundColor: badge.bg }}>
                      <AppText
                        variant="body-semibold"
                        style={{ fontSize: 11, color: badge.text, textTransform: 'capitalize' }}
                      >
                        {tx.Pay_Status}
                      </AppText>
                    </View>
                  </View>
                  <View className="mt-1.5 flex-row items-center justify-between">
                    <AppText style={{ fontSize: 11.5, color: '#64748B' }}>
                      {tx.Pay_Reference} · {formatDate(tx.Pay_PaidAt || tx.Pay_CreatedAt)}
                    </AppText>
                    <AppText variant="body-bold" style={{ fontSize: 13, color: '#0F172A' }}>
                      {formatPeso(tx.Pay_AmountCentavos)}
                    </AppText>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}
