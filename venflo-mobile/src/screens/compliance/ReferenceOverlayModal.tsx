import { Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import type { ComplianceCheckItem, FireCodeArticleOut, FireCodeRuleOut } from '../../api/types';
import AppText from '../../components/AppText';
import { IconCheck, IconWarning, IconX } from '../../components/icons/Icons';

interface ReferenceOverlayModalProps {
  visible: boolean;
  onClose: () => void;
  rule?: FireCodeRuleOut;
  article?: FireCodeArticleOut;
  check?: ComplianceCheckItem;
}

export default function ReferenceOverlayModal({
  visible,
  onClose,
  rule,
  article,
  check,
}: ReferenceOverlayModalProps) {
  const { width } = useWindowDimensions();

  if (!visible || (!rule && !article)) return null;

  const section = article?.FrcA_Section || rule?.Frcode_Section || 'RA 9514';
  const chapter = article?.FrcA_Chapter || rule?.Frcode_Category || 'Life Safety Code';
  const title = article?.FrcA_Title || rule?.Frcode_Title || 'Rule Reference';
  const compliance = article?.FrcA_Compliance || 'mandatory';
  const isMandatory = compliance.toLowerCase() === 'mandatory';
  const version = article?.FrcA_RuleVersion ?? rule?.Frcode_Version;

  // Threshold derivation
  const rawOperator = article?.FrcA_ThresholdOperator;
  const operator = rawOperator === '>=' ? '≥' : rawOperator === '<=' ? '≤' : rawOperator || '≥';
  const value = article?.FrcA_Threshold ?? rule?.Frcode_Value;
  const unit = article?.FrcA_ThresholdUnit || rule?.Frcode_Unit || '';
  const thresholdText = value != null ? `${operator} ${value} ${unit}`.trim() : null;

  const plainText = article?.FrcA_PlainText?.trim() || rule?.Frcode_Description?.trim();
  const why = article?.FrcA_Why?.trim();

  // Status for the current layout if a matching check exists
  const checkStatus = check?.status;
  const isViolation = checkStatus === 'fail';
  const isWarning = checkStatus === 'warn';
  const isPass = checkStatus === 'pass';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        className="flex-1 items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(10, 15, 40, 0.45)' }}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close overlay"
        />

        <View
          className="rounded-2xl border border-venflo-border bg-white p-4"
          style={{
            width: Math.min(width - 32, 540),
            maxHeight: '88%',
            elevation: 8,
            shadowColor: '#0A0F28',
            shadowOpacity: 0.18,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
          }}
        >
          {/* Header */}
          <View className="flex-row items-start justify-between gap-3 border-b border-venflo-border/60 pb-3">
            <View className="flex-1 min-w-0">
              <AppText variant="mono" tone="soft" className="text-[10px] uppercase tracking-[0.12em]">
                {chapter} · {section}
              </AppText>
              <AppText variant="display-semibold" className="mt-0.5 text-[15px] leading-snug text-venflo-blue-dark">
                {title}
              </AppText>
            </View>

            {/* X button */}
            <TouchableOpacity
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close reference overlay"
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: '#F1F4F9',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <IconX size={15} color="#475569" />
            </TouchableOpacity>
          </View>

          {/* Body */}
          <ScrollView
            className="mt-3"
            style={{ flexGrow: 0, flexShrink: 1 }}
            contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
            showsVerticalScrollIndicator
            keyboardShouldPersistTaps="handled"
          >
            {/* Badges */}
            <View className="flex-row flex-wrap items-center gap-2">
              <View
                style={{ backgroundColor: isMandatory ? '#FEE2E2' : '#EEF1F6' }}
                className="rounded-full px-2.5 py-0.5"
              >
                <AppText
                  variant="body-bold"
                  style={{ color: isMandatory ? '#B91C1C' : '#475569' }}
                  className="text-[9.5px] uppercase tracking-wide"
                >
                  {isMandatory ? 'Mandatory' : 'Advisory'}
                </AppText>
              </View>

              {version != null && (
                <View className="rounded-full bg-venflo-gray-100 px-2.5 py-0.5">
                  <AppText variant="mono" tone="soft" className="text-[10px]">
                    rule v{version}
                  </AppText>
                </View>
              )}

              {rule?.Frcode_Metric && (
                <View className="rounded-full bg-venflo-navy-tint/60 px-2.5 py-0.5">
                  <AppText variant="mono" tone="blue" className="text-[10px]">
                    {rule.Frcode_Metric}
                  </AppText>
                </View>
              )}
            </View>

            {/* Safety Threshold Requirement */}
            {thresholdText ? (
              <View className="rounded-xl border border-venflo-border bg-venflo-gray-50/70 p-3">
                <AppText variant="mono" tone="soft" className="text-[10px] uppercase tracking-[0.08em]">
                  Safety Threshold Requirement
                </AppText>
                <AppText variant="display" className="mt-1 text-[18px] text-venflo-blue-dark">
                  {thresholdText}
                </AppText>
              </View>
            ) : null}

            {/* Current Layout Check Status */}
            {check ? (
              <View
                style={{
                  backgroundColor: isViolation ? '#FEE2E2' : isWarning ? '#FFFBEB' : isPass ? '#ECFDF5' : '#F8FAFC',
                  borderColor: isViolation ? '#FCA5A5' : isWarning ? '#FDE68A' : isPass ? '#A7F3D0' : '#E2E8F0',
                }}
                className="rounded-xl border p-3"
              >
                <View className="flex-row items-center gap-1.5">
                  {isViolation || isWarning ? (
                    <IconWarning size={14} color={isViolation ? '#B91C1C' : '#B45309'} />
                  ) : isPass ? (
                    <IconCheck size={14} color="#047857" />
                  ) : null}
                  <AppText
                    variant="body-bold"
                    style={{ color: isViolation ? '#B91C1C' : isWarning ? '#B45309' : isPass ? '#047857' : '#334155' }}
                    className="text-[11.5px]"
                  >
                    Current Layout: {isViolation ? 'Breached (Violation)' : isWarning ? 'Warning' : isPass ? 'Compliant (Pass)' : 'Evaluated'}
                  </AppText>
                </View>
                {check.detail ? (
                  <AppText className="mt-1 text-[11.5px] leading-relaxed text-[#334155]">
                    {check.detail}
                  </AppText>
                ) : null}
              </View>
            ) : null}

            {/* Provision plain text / Rule Description */}
            {plainText ? (
              <View>
                <AppText variant="body-semibold" className="text-[12px] text-venflo-text">
                  RA 9514 Provision Text
                </AppText>
                <AppText className="mt-1 text-[12px] leading-relaxed text-venflo-text-soft">
                  {plainText}
                </AppText>
              </View>
            ) : null}

            {/* Why it matters */}
            {why ? (
              <View className="rounded-xl border border-venflo-blue/20 bg-venflo-navy-tint/30 p-3">
                <AppText variant="body-semibold" tone="blue" className="text-[11.5px]">
                  Why this standard matters
                </AppText>
                <AppText className="mt-0.5 text-[11.5px] leading-relaxed text-[#2D3E6B]">
                  {why}
                </AppText>
              </View>
            ) : null}
          </ScrollView>

          {/* Footer Close */}
          <TouchableOpacity
            onPress={onClose}
            className="mt-3 w-full items-center justify-center rounded-xl bg-venflo-blue py-2.5"
            accessibilityRole="button"
            accessibilityLabel="Close reference"
          >
            <AppText variant="body-semibold" style={{ color: '#FFFFFF' }} className="text-[13px]">
              Close
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
