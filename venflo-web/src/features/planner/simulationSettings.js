export const DEFAULT_CALIBRATION = {
  seed: '42', trialCount: '1', speedStd: '0.15', personalSpace: '1',
  source: 'assumptions', notes: '',
};

export function calibrationError(settings) {
  const { seed, speedStd, personalSpace, trialCount, source, notes } = settings;
  if (seed === '' || !Number.isInteger(Number(seed)) || Number(seed) < 0 || Number(seed) > 4294967295) {
    return 'Set a whole seed from 0 to 4294967295 in Advanced calibration.';
  }
  if (speedStd === '' || !Number.isFinite(Number(speedStd)) || Number(speedStd) < 0 || Number(speedStd) > 0.5) {
    return 'Set walking speed variation from 0 to 0.5 m/s in Advanced calibration.';
  }
  if (personalSpace === '' || !Number.isFinite(Number(personalSpace)) || Number(personalSpace) < 0.5 || Number(personalSpace) > 2) {
    return 'Set personal-space response from 0.5 to 2 in Advanced calibration.';
  }
  if (![1, 3, 5].includes(Number(trialCount))) return 'Choose 1, 3 or 5 trials.';
  if (source === 'observations' && !notes.trim()) return 'Describe your observation source in Advanced calibration.';
  if (notes.length > 500) return 'Keep observation notes within 500 characters.';
  return '';
}

export function calibrationRequest(settings) {
  return {
    Sim_Seed: Number(settings.seed), Sim_TrialCount: Number(settings.trialCount),
    Sim_SpeedStdMps: Number(settings.speedStd), Sim_PersonalSpaceScale: Number(settings.personalSpace),
    Sim_CalibrationSource: settings.source, Sim_CalibrationNotes: settings.notes.trim(),
  };
}
