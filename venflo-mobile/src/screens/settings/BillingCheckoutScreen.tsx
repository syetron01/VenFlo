import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { billingApi } from '../../api/endpoints';
import type { BillingPlanOut, CheckoutResponse, PaymentMethodOut } from '../../api/types';
import AppText from '../../components/AppText';
import PrimaryButton from '../../components/PrimaryButton';
import PaymentStatusCard from '../../components/PaymentStatusCard';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { setUserTier } from '../../store/authSlice';
import type { SettingsStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeProvider';

const FALLBACK_PLANS: BillingPlanOut[] = [
  {
    id: 'premium_monthly',
    name: 'Premium Monthly',
    tier: 'premium',
    billing_cycle: 'monthly',
    duration_days: 30,
    amount_centavos: 49900,
    amount: 499,
    currency: 'PHP',
    badge: 'Flexible',
    description: 'Monthly access',
    features: ['Unlimited projects', 'AI Capture & Auto-Fix', 'Simulation & PDF export'],
  },
  {
    id: 'premium_annual',
    name: 'Premium Annual',
    tier: 'premium',
    billing_cycle: 'annual',
    duration_days: 365,
    amount_centavos: 479000,
    amount: 4790,
    currency: 'PHP',
    badge: 'Save 20%',
    description: 'Annual access',
    features: ['Everything in Monthly', '2 months free', 'Priority updates'],
  },
];

const FREE_TIER_FEATURES = [
  'Up to 2 active projects',
  'Standard floor plan & asset viewer',
  'Live RA 9514 checks & violation details',
  'Fire Code knowledge base',
];

const FALLBACK_METHODS: PaymentMethodOut[] = [
  { id: 'gcash', label: 'GCash', description: '', category: 'e-wallet' },
  { id: 'maya', label: 'Maya', description: '', category: 'e-wallet' },
  { id: 'card', label: 'Card', description: '', category: 'card' },
  { id: 'bank_transfer', label: 'Bank', description: '', category: 'bank' },
];

const METHOD_SHORT: Record<string, string> = {
  gcash: 'GCash',
  maya: 'Maya',
  card: 'Card',
  bank_transfer: 'Bank',
};

const BANKS = ['BPI', 'UnionBank', 'BDO', 'Metrobank', 'RCBC', 'InstaPay / PESONet'];

function formatPeso(centavos: number) {
  return `₱${((Number(centavos) || 0) / 100).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function BillingCheckoutScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<SettingsStackParamList>>();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isFree = currentUser?.User_Tier !== 'premium';
  const { palette } = useTheme();

  const [plans, setPlans] = useState<BillingPlanOut[]>(FALLBACK_PLANS);
  const [methods, setMethods] = useState<PaymentMethodOut[]>(FALLBACK_METHODS);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedPlanId, setSelectedPlanId] = useState('premium_monthly');
  const [selectedMethod, setSelectedMethod] = useState('gcash');

  const [billingName, setBillingName] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [company, setCompany] = useState('');

  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [walletMobile, setWalletMobile] = useState('');
  const [walletName, setWalletName] = useState('');
  const [bankName, setBankName] = useState('BPI');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankAccountRef, setBankAccountRef] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pendingSession, setPendingSession] = useState<CheckoutResponse | null>(null);
  const [paidReceipt, setPaidReceipt] = useState<{
    reference: string;
    planName: string;
    methodLabel: string;
    amountCentavos: number;
    detail: string;
  } | null>(null);
  const [failedResult, setFailedResult] = useState<{
    reference: string;
    methodLabel: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    const fullName = `${currentUser.User_FirstName ?? ''} ${currentUser.User_LastName ?? ''}`.trim();
    setBillingName((prev) => prev || fullName);
    setBillingEmail((prev) => prev || currentUser.User_Email || '');
    setCompany((prev) => prev || currentUser.User_Company || '');
    setCardHolder((prev) => prev || fullName);
    setWalletName((prev) => prev || fullName);
    setBankAccountName((prev) => prev || fullName);
  }, [currentUser]);

  const loadPlans = useCallback(async () => {
    try {
      const res = await billingApi.getPlans();
      if (res.plans?.length) setPlans(res.plans);
      if (res.payment_methods?.length) setMethods(res.payment_methods);
    } catch {
      // Keep fallback plans so UI remains usable offline
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || plans[0],
    [plans, selectedPlanId]
  );

  const buildCredentialsPayload = (): Record<string, string> => {
    if (selectedMethod === 'card') {
      return {
        cardholder_name: cardHolder.trim(),
        card_number: cardNumber.replace(/\s+/g, ''),
        expiry: cardExpiry.trim(),
        cvv: cardCvv.trim(),
      };
    }
    if (selectedMethod === 'gcash' || selectedMethod === 'maya') {
      const compact = walletMobile.replace(/[\s-]+/g, '');
      const normalizedMobile = /^9\d{9}$/.test(compact)
        ? `+63${compact}`
        : /^639\d{9}$/.test(compact)
          ? `+${compact}`
          : compact;
      return {
        mobile_number: normalizedMobile,
        account_name: walletName.trim(),
      };
    }
    return {
      bank_name: bankName.trim(),
      account_name: bankAccountName.trim(),
      account_reference: bankAccountRef.trim(),
    };
  };

  const handleStartCheckout = async () => {
    if (!selectedPlan) return;
    setError(null);
    setPaidReceipt(null);
    setFailedResult(null);
    setSubmitting(true);
    try {
      const res = await billingApi.createCheckout({
        plan_id: selectedPlan.id,
        payment_method: selectedMethod,
        payment_credentials: buildCredentialsPayload(),
        billing_name: billingName.trim() || null,
        billing_email: billingEmail.trim() || null,
        company: company.trim() || null,
      });
      setPendingSession(res);
      setStep(3);
    } catch (err) {
      setError((err as Error).message || 'Could not initiate checkout.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSandbox = async (outcome: 'paid' | 'failed' | 'cancelled') => {
    const reference = pendingSession?.transaction?.Pay_Reference;
    if (!reference) return;
    setConfirming(true);
    setError(null);
    try {
      const res = await billingApi.confirmCheckout(reference, outcome);
      if (res.tier === 'free' || res.tier === 'premium') {
        dispatch(setUserTier(res.tier));
      }
      const paidPlan = pendingSession.plan || selectedPlan;
      const paidAmount = pendingSession.transaction?.Pay_AmountCentavos ?? paidPlan.amount_centavos;
      const methodDisplay =
        pendingSession.transaction?.Pay_Meta?.credential_summary?.display ||
        METHOD_SHORT[selectedMethod] ||
        selectedMethod;

      setPendingSession(null);

      if (outcome === 'paid') {
        setPaidReceipt({
          reference,
          planName: paidPlan.name,
          methodLabel: methodDisplay,
          amountCentavos: paidAmount,
          detail: res.detail || 'Payment confirmed. Premium is now active.',
        });
      } else if (outcome === 'failed') {
        setFailedResult({ reference, methodLabel: methodDisplay });
      } else {
        setStep(2);
      }
    } catch (err) {
      setError((err as Error).message || 'Unable to confirm payment.');
    } finally {
      setConfirming(false);
    }
  };

  const inputStyle = {
    borderWidth: 1,
    borderColor: '#DCE1EE',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#0F172A',
  } as const;

  const steps: Array<{ num: 1 | 2 | 3; label: string }> = [
    { num: 1, label: 'Plan' },
    { num: 2, label: 'Payment' },
    { num: 3, label: paidReceipt ? 'Receipt' : failedResult ? 'Failed' : 'Confirm' },
  ];

  return (
    <ScrollView
      className="flex-1 bg-[#F3F5FA]"
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}
    >
      {/* Compact Stepper */}
      <View className="flex-row items-center justify-between rounded-2xl bg-white px-4 py-3 shadow-sm">
        <View className="flex-row items-center gap-2">
          {steps.map((s, idx) => {
            const isCurrent = step === s.num;
            const isDone = step > s.num || (s.num === 3 && Boolean(paidReceipt));
            return (
              <View key={s.num} className="flex-row items-center gap-1.5">
                <TouchableOpacity
                  disabled={Boolean(paidReceipt) || s.num >= step}
                  onPress={() => s.num < step && setStep(s.num)}
                  className="rounded-full px-2.5 py-1"
                  style={{
                    backgroundColor: isCurrent
                      ? palette.blue
                      : isDone
                        ? '#E6F8EF'
                        : '#F1F3F9',
                  }}
                >
                  <AppText
                    variant="body-semibold"
                    style={{
                      fontSize: 11.5,
                      color: isCurrent ? '#FFFFFF' : isDone ? '#0E7A45' : '#64748B',
                    }}
                  >
                    {isDone && !isCurrent ? '✓' : s.num}. {s.label}
                  </AppText>
                </TouchableOpacity>
                {idx < steps.length - 1 && (
                  <AppText style={{ color: '#CBD5E1', fontSize: 13 }}>›</AppText>
                )}
              </View>
            );
          })}
        </View>

        <View className="rounded-full bg-[#FFF7E6] px-2.5 py-0.5">
          <AppText variant="body-semibold" style={{ fontSize: 11, color: '#9A5B00' }}>
            Sandbox
          </AppText>
        </View>
      </View>

      {error && (
        <View className="rounded-xl border border-[#F8C2C0] bg-[#FDECEC] p-3.5">
          <AppText style={{ color: '#B42318', fontSize: 13 }}>{error}</AppText>
        </View>
      )}

      {/* STEP 1: PLAN */}
      {step === 1 && (
        <View className="gap-3">
          {/* Free Tier baseline reference */}
          <View
            className="rounded-2xl bg-white p-4"
            style={{ borderWidth: 1.5, borderColor: '#E2E8F0' }}
          >
            <View className="flex-row items-center justify-between">
              <AppText variant="body-bold" style={{ fontSize: 16, color: '#0F172A' }}>
                Free Tier
              </AppText>
              <View className="rounded-full bg-[#E2E8F0] px-2.5 py-0.5">
                <AppText variant="body-bold" style={{ fontSize: 10.5, color: '#334155' }}>
                  {isFree ? 'Current Plan' : 'Base Plan'}
                </AppText>
              </View>
            </View>

            <View className="mt-2 flex-row items-baseline gap-1">
              <AppText variant="display" style={{ fontSize: 24, color: '#0F172A' }}>
                ₱0
              </AppText>
              <AppText style={{ fontSize: 13, color: '#64748B' }}>
                / forever
              </AppText>
            </View>

            <AppText style={{ marginTop: 4, fontSize: 12.5, color: '#64748B' }}>
              Draw and check a venue before committing to a layout.
            </AppText>

            <View className="mt-3 gap-1 border-t border-[#E2E8F0] pt-2.5">
              {FREE_TIER_FEATURES.map((feat) => (
                <AppText key={feat} style={{ fontSize: 12.5, color: '#475569' }}>
                  ✓ {feat}
                </AppText>
              ))}
            </View>
          </View>

          {plans.map((plan) => {
            const selected = plan.id === selectedPlanId;
            return (
              <TouchableOpacity
                key={plan.id}
                onPress={() => setSelectedPlanId(plan.id)}
                className="rounded-2xl bg-white p-4 shadow-sm"
                style={{
                  borderWidth: 2,
                  borderColor: selected ? palette.blue : '#E2E8F0',
                  backgroundColor: selected ? '#F5F8FF' : '#FFFFFF',
                }}
              >
                <View className="flex-row items-center justify-between">
                  <AppText variant="body-bold" style={{ fontSize: 16, color: '#0F172A' }}>
                    {plan.name}
                  </AppText>
                  {plan.badge && (
                    <View className="rounded-full bg-[#E3A82F] px-2.5 py-0.5">
                      <AppText variant="body-bold" style={{ fontSize: 10.5, color: '#0B1445' }}>
                        {plan.badge}
                      </AppText>
                    </View>
                  )}
                </View>

                <View className="mt-2 flex-row items-baseline gap-1">
                  <AppText variant="display" style={{ fontSize: 24, color: '#0F172A' }}>
                    {formatPeso(plan.amount_centavos)}
                  </AppText>
                  <AppText style={{ fontSize: 13, color: '#64748B' }}>
                    / {plan.billing_cycle === 'annual' ? 'year' : 'month'}
                  </AppText>
                </View>

                {plan.description ? (
                  <AppText style={{ marginTop: 4, fontSize: 12.5, color: '#64748B' }}>
                    {plan.description}
                  </AppText>
                ) : null}

                <View className="mt-3 gap-1 border-t border-[#E2E8F0] pt-2.5">
                  {plan.features.map((feat) => (
                    <AppText key={feat} style={{ fontSize: 12.5, color: '#475569' }}>
                      ✓ {feat}
                    </AppText>
                  ))}
                </View>
              </TouchableOpacity>
            );
          })}

          <PrimaryButton
            label="Continue to Payment →"
            onPress={() => setStep(2)}
            className="mt-1"
          />
        </View>
      )}

      {/* STEP 2: PAYMENT METHOD & CREDENTIALS */}
      {step === 2 && (
        <View style={{ gap: 14 }}>
          {/* Order Summary — mirrors the web checkout's receipt panel. */}
          <View className="rounded-2xl bg-white p-4 shadow-sm">
            <View className="flex-row items-center justify-between">
              <AppText variant="body-bold" style={{ fontSize: 15, color: '#0F172A' }}>
                Order Summary
              </AppText>
              <TouchableOpacity onPress={() => setStep(1)}>
                <AppText variant="body-semibold" style={{ fontSize: 12.5, color: palette.blue }}>
                  Change plan
                </AppText>
              </TouchableOpacity>
            </View>

            <View className="mt-3 gap-2.5">
              <View className="flex-row justify-between">
                <AppText style={{ fontSize: 13, color: '#64748B' }}>Plan</AppText>
                <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
                  {selectedPlan.name}
                </AppText>
              </View>
              <View className="flex-row justify-between">
                <AppText style={{ fontSize: 13, color: '#64748B' }}>Billing cycle</AppText>
                <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A', textTransform: 'capitalize' }}>
                  {selectedPlan.billing_cycle}
                </AppText>
              </View>
              <View className="flex-row justify-between">
                <AppText style={{ fontSize: 13, color: '#64748B' }}>Payment method</AppText>
                <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
                  {methods.find((m) => m.id === selectedMethod)?.label || METHOD_SHORT[selectedMethod] || selectedMethod}
                </AppText>
              </View>
              <View className="flex-row justify-between border-t border-[#E2E8F0] pt-2.5">
                <AppText variant="body-semibold" style={{ fontSize: 13.5, color: '#0F172A' }}>
                  Total due today
                </AppText>
                <AppText variant="body-bold" style={{ fontSize: 16, color: '#0F172A' }}>
                  {formatPeso(selectedPlan.amount_centavos)}
                </AppText>
              </View>
            </View>
          </View>

          <View className="rounded-2xl bg-white p-4 shadow-sm" style={{ gap: 14 }}>
          <View className="flex-row items-center justify-between">
            <AppText variant="body-bold" style={{ fontSize: 15, color: '#0F172A' }}>
              Payment Method
            </AppText>
            <AppText variant="body-semibold" style={{ fontSize: 13, color: palette.blue }}>
              {formatPeso(selectedPlan.amount_centavos)}
            </AppText>
          </View>

          <View className="flex-row gap-2">
            {methods.map((m) => {
              const selected = m.id === selectedMethod;
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => setSelectedMethod(m.id)}
                  className="flex-1 items-center rounded-xl py-2.5"
                  style={{
                    borderWidth: 1.5,
                    borderColor: selected ? palette.blue : '#DCE1EE',
                    backgroundColor: selected ? '#F5F8FF' : '#FFFFFF',
                  }}
                >
                  <AppText
                    variant="body-bold"
                    style={{ fontSize: 12.5, color: selected ? palette.blue : '#334155' }}
                  >
                    {METHOD_SHORT[m.id] || m.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>

          {selectedMethod === 'card' && (
            <View style={{ gap: 10 }}>
              <TextInput
                value={cardHolder}
                onChangeText={setCardHolder}
                placeholder="Cardholder Name"
                style={inputStyle}
              />
              <TextInput
                value={cardNumber}
                onChangeText={(text) => {
                  const digits = text.replace(/\D/g, '').slice(0, 19);
                  setCardNumber(digits.replace(/(.{4})/g, '$1 ').trim());
                }}
                keyboardType="number-pad"
                placeholder="Card Number (e.g. 4242 4242 4242 4242)"
                maxLength={23}
                style={inputStyle}
              />
              <View className="flex-row gap-2.5">
                <TextInput
                  value={cardExpiry}
                  onChangeText={(text) => {
                    const digits = text.replace(/\D/g, '').slice(0, 4);
                    setCardExpiry(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits);
                  }}
                  keyboardType="number-pad"
                  placeholder="MM/YY"
                  maxLength={5}
                  style={[inputStyle, { flex: 1 }]}
                />
                <TextInput
                  value={cardCvv}
                  onChangeText={(text) => setCardCvv(text.replace(/\D/g, '').slice(0, 4))}
                  keyboardType="number-pad"
                  secureTextEntry
                  placeholder="CVV"
                  maxLength={4}
                  style={[inputStyle, { flex: 1 }]}
                />
              </View>
            </View>
          )}

          {(selectedMethod === 'gcash' || selectedMethod === 'maya') && (
            <View style={{ gap: 12 }}>
              <View style={{ gap: 6 }}>
                <AppText variant="body-semibold" style={{ fontSize: 11.5, letterSpacing: 0.4, textTransform: 'uppercase', color: '#64748B' }}>
                  Mobile number <AppText tone="red">*</AppText>
                </AppText>
                <View
                  style={{
                    height: 46,
                    flexDirection: 'row',
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: '#DCE1EE',
                    borderRadius: 10,
                    backgroundColor: '#FFFFFF',
                    overflow: 'hidden',
                  }}
                >
                  <View style={{ paddingHorizontal: 12, borderRightWidth: 1, borderRightColor: '#E2E8F0' }}>
                    <AppText variant="body-semibold" style={{ fontSize: 13, color: '#64748B' }}>
                      +63
                    </AppText>
                  </View>
                  <TextInput
                    value={walletMobile}
                    onChangeText={setWalletMobile}
                    keyboardType="phone-pad"
                    accessibilityLabel={`${METHOD_SHORT[selectedMethod]} mobile number`}
                    placeholder="917 123 4567"
                    placeholderTextColor="#94A3B8"
                    style={{
                      flex: 1,
                      paddingHorizontal: 12,
                      fontSize: 13.5,
                      color: '#0F172A',
                    }}
                  />
                </View>
                <AppText tone="soft" style={{ fontSize: 11 }}>
                  Enter the 10-digit {METHOD_SHORT[selectedMethod]} number registered to this account.
                </AppText>
              </View>

              <View style={{ gap: 6 }}>
                <AppText variant="body-semibold" style={{ fontSize: 11.5, letterSpacing: 0.4, textTransform: 'uppercase', color: '#64748B' }}>
                  Account name <AppText tone="red">*</AppText>
                </AppText>
                <TextInput
                  value={walletName}
                  onChangeText={setWalletName}
                  accessibilityLabel={`${METHOD_SHORT[selectedMethod]} account name`}
                  placeholder="Name on the account"
                  placeholderTextColor="#94A3B8"
                  style={inputStyle}
                />
              </View>
            </View>
          )}

          {selectedMethod === 'bank_transfer' && (
            <View style={{ gap: 10 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {BANKS.map((b) => (
                  <TouchableOpacity
                    key={b}
                    onPress={() => setBankName(b)}
                    className="rounded-full px-3 py-1.5"
                    style={{
                      borderWidth: 1,
                      borderColor: bankName === b ? palette.blue : '#DCE1EE',
                      backgroundColor: bankName === b ? '#F5F8FF' : '#FFFFFF',
                    }}
                  >
                    <AppText
                      variant="body-semibold"
                      style={{ fontSize: 12, color: bankName === b ? palette.blue : '#475569' }}
                    >
                      {b}
                    </AppText>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TextInput
                value={bankAccountName}
                onChangeText={setBankAccountName}
                placeholder="Account Holder Name"
                style={inputStyle}
              />
              <TextInput
                value={bankAccountRef}
                onChangeText={setBankAccountRef}
                placeholder="Account / Reference Number"
                style={inputStyle}
              />
            </View>
          )}

          {/* Billing details — always visible, matching the web checkout. */}
          <View style={{ borderTopWidth: 1, borderTopColor: '#EEF1F6', paddingTop: 12, gap: 12 }}>
            <AppText variant="body-bold" style={{ fontSize: 13, color: '#0F172A' }}>
              Billing details
            </AppText>

            <View style={{ gap: 6 }}>
              <AppText variant="body-semibold" style={{ fontSize: 11.5, letterSpacing: 0.4, textTransform: 'uppercase', color: '#64748B' }}>
                Full name
              </AppText>
              <TextInput
                value={billingName}
                onChangeText={setBillingName}
                accessibilityLabel="Billing full name"
                placeholder="Full name"
                placeholderTextColor="#94A3B8"
                style={inputStyle}
              />
            </View>

            <View style={{ gap: 6 }}>
              <AppText variant="body-semibold" style={{ fontSize: 11.5, letterSpacing: 0.4, textTransform: 'uppercase', color: '#64748B' }}>
                Email for receipt
              </AppText>
              <TextInput
                value={billingEmail}
                onChangeText={setBillingEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                accessibilityLabel="Email for receipt"
                placeholder="Receipt email"
                placeholderTextColor="#94A3B8"
                style={inputStyle}
              />
            </View>

            <View style={{ gap: 6 }}>
              <AppText variant="body-semibold" style={{ fontSize: 11.5, letterSpacing: 0.4, textTransform: 'uppercase', color: '#64748B' }}>
                Company (optional)
              </AppText>
              <TextInput
                value={company}
                onChangeText={setCompany}
                accessibilityLabel="Company, optional"
                placeholder="Company (optional)"
                placeholderTextColor="#94A3B8"
                style={inputStyle}
              />
            </View>
          </View>

          <View className="flex-row gap-2.5">
            <TouchableOpacity
              onPress={() => setStep(1)}
              className="items-center justify-center rounded-xl border border-[#DCE1EE] px-4 py-3"
            >
              <AppText variant="body-semibold" style={{ fontSize: 13, color: '#334155' }}>
                Back
              </AppText>
            </TouchableOpacity>
            <View className="flex-1">
              <PrimaryButton
                label={submitting ? 'Creating…' : `Pay ${formatPeso(selectedPlan.amount_centavos)}`}
                busy={submitting}
                onPress={handleStartCheckout}
              />
            </View>
          </View>
        </View>
        </View>
      )}

      {/* STEP 3A: AUTHORIZE SANDBOX */}
      {step === 3 && pendingSession && !paidReceipt && !failedResult && (
        <View className="rounded-2xl bg-white p-4 shadow-sm" style={{ gap: 14 }}>
          <View className="flex-row items-center justify-between">
            <AppText variant="body-bold" style={{ fontSize: 16, color: '#0F172A' }}>
              Authorize Payment
            </AppText>
            <AppText style={{ fontSize: 11.5, color: '#64748B' }}>
              {pendingSession.transaction.Pay_Reference}
            </AppText>
          </View>

          <View className="rounded-xl bg-[#F7F8FC] p-3.5" style={{ gap: 8 }}>
            <View className="flex-row justify-between">
              <AppText style={{ fontSize: 13, color: '#64748B' }}>Plan</AppText>
              <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
                {pendingSession.plan.name}
              </AppText>
            </View>
            <View className="flex-row justify-between">
              <AppText style={{ fontSize: 13, color: '#64748B' }}>Method</AppText>
              <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
                {pendingSession.transaction.Pay_Meta?.credential_summary?.display ||
                  METHOD_SHORT[selectedMethod]}
              </AppText>
            </View>
            <View className="flex-row justify-between border-t border-[#E2E8F0] pt-2">
              <AppText variant="body-semibold" style={{ fontSize: 13.5, color: '#0F172A' }}>
                Total Due
              </AppText>
              <AppText variant="body-bold" style={{ fontSize: 15, color: '#0F172A' }}>
                {formatPeso(pendingSession.transaction.Pay_AmountCentavos)}
              </AppText>
            </View>
          </View>

          <PrimaryButton
            label={confirming ? 'Processing…' : 'Simulate Successful Payment'}
            busy={confirming}
            onPress={() => handleConfirmSandbox('paid')}
          />

          <View className="flex-row gap-2.5">
            <TouchableOpacity
              disabled={confirming}
              onPress={() => handleConfirmSandbox('failed')}
              className="flex-1 items-center rounded-xl border border-[#F8C2C0] bg-[#FDECEC] py-2.5"
            >
              <AppText variant="body-semibold" style={{ fontSize: 13, color: '#B42318' }}>
                Simulate Failure
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={confirming}
              onPress={() => handleConfirmSandbox('cancelled')}
              className="flex-1 items-center rounded-xl border border-[#DCE1EE] bg-white py-2.5"
            >
              <AppText variant="body-semibold" style={{ fontSize: 13, color: '#334155' }}>
                Cancel
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* STEP 3B: PAID SUCCESS */}
      {step === 3 && paidReceipt && (
        <View className="items-start rounded-2xl bg-white p-5 shadow-sm" style={{ gap: 14 }}>
          <PaymentStatusCard
            variant="success"
            label="Payment Paid!"
            onPress={() => navigation.navigate('BillingOverview')}
          />
          <View>
            <AppText variant="body-bold" style={{ fontSize: 16, color: '#0E7A45' }}>
              {paidReceipt.detail}
            </AppText>
            <AppText style={{ marginTop: 4, fontSize: 13, color: '#475569' }}>
              Ref {paidReceipt.reference} · {paidReceipt.planName} ({formatPeso(paidReceipt.amountCentavos)}) via{' '}
              {paidReceipt.methodLabel}
            </AppText>
          </View>
          <View className="w-full">
            <PrimaryButton
              label="View Billing & History"
              onPress={() => navigation.navigate('BillingOverview')}
            />
          </View>
        </View>
      )}

      {/* STEP 3C: FAILED PAYMENT */}
      {step === 3 && failedResult && (
        <View className="items-start rounded-2xl bg-white p-5 shadow-sm" style={{ gap: 14 }}>
          <PaymentStatusCard
            variant="failed"
            label="Payment Failed"
            onPress={() => {
              setFailedResult(null);
              setStep(2);
            }}
          />
          <View>
            <AppText variant="body-bold" style={{ fontSize: 16, color: '#B42318' }}>
              Payment could not be completed
            </AppText>
            <AppText style={{ marginTop: 4, fontSize: 13, color: '#475569' }}>
              Try again or use a different payment method. (Ref {failedResult.reference} · {failedResult.methodLabel})
            </AppText>
          </View>
          <View className="w-full flex-row gap-2.5">
            <View className="flex-1">
              <PrimaryButton
                label="Try Again"
                onPress={() => {
                  setFailedResult(null);
                  setStep(2);
                }}
              />
            </View>
            <TouchableOpacity
              onPress={() => {
                const next = methods.find((m) => m.id !== selectedMethod)?.id || 'gcash';
                setSelectedMethod(next);
                setFailedResult(null);
                setStep(2);
              }}
              className="items-center justify-center rounded-xl border border-[#DCE1EE] px-4 py-3"
            >
              <AppText variant="body-semibold" style={{ fontSize: 13, color: '#334155' }}>
                Different Method
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </ScrollView>
  );
}
