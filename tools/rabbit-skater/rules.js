// Rabbit Skater HTML5 spinoff — shared core rules (stage 10).
// Mirrors the Android ComboTracker and DailyMissionCatalog exactly so a run on
// the web uses the same combo, fever and daily-mission maths as the app.
// Pure ES module: no DOM access, unit-tested with Node.

export const COMBO_WINDOW_SECONDS = 2.0;
export const FEVER_THRESHOLD = 8;
export const FEVER_SECONDS = 6.0;
export const MAX_MULTIPLIER = 5;
export const FEVER_MULTIPLIER = 2;
export const MAX_COIN_VALUE = 10;
export const DAY_MILLIS = 86400000;

export class ComboTracker {
  constructor(options = {}) {
    this.windowSeconds = options.windowSeconds ?? COMBO_WINDOW_SECONDS;
    this.feverThreshold = options.feverThreshold ?? FEVER_THRESHOLD;
    this.feverSeconds = options.feverSeconds ?? FEVER_SECONDS;
    this.maxMultiplier = options.maxMultiplier ?? MAX_MULTIPLIER;
    this.feverMultiplier = options.feverMultiplier ?? FEVER_MULTIPLIER;
    this.maxCoinValue = options.maxCoinValue ?? MAX_COIN_VALUE;
    this.reset();
  }

  reset() {
    this.combo = 0;
    this.best = 0;
    this.sinceLastCoin = 0;
    this.feverRemaining = 0;
    this.fevers = 0;
  }

  multiplier() {
    return Math.min(1 + Math.floor(this.combo / 3), this.maxMultiplier);
  }

  coinValue() {
    return Math.min(this.multiplier() * (this.feverRemaining > 0 ? this.feverMultiplier : 1), this.maxCoinValue);
  }

  get state() {
    return {
      combo: this.combo,
      bestCombo: this.best,
      multiplier: this.multiplier(),
      feverActive: this.feverRemaining > 0,
      feverRemaining: Math.max(0, this.feverRemaining),
      feverStarts: this.fevers,
      coinValue: this.coinValue(),
    };
  }

  onCoin() {
    this.combo += 1;
    if (this.combo > this.best) this.best = this.combo;
    this.sinceLastCoin = 0;
    if (this.combo % this.feverThreshold === 0) {
      this.feverRemaining = this.feverSeconds;
      this.fevers += 1;
    }
    return this.coinValue();
  }

  update(deltaSeconds) {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new RangeError('Combo clock needs a finite delta');
    }
    let broke = false;
    if (this.combo > 0) {
      this.sinceLastCoin += deltaSeconds;
      if (this.sinceLastCoin > this.windowSeconds) {
        this.combo = 0;
        this.sinceLastCoin = 0;
        broke = true;
      }
    }
    if (this.feverRemaining > 0) this.feverRemaining = Math.max(0, this.feverRemaining - deltaSeconds);
    return broke;
  }
}

export function dailyMissionsForDay(epochDay) {
  const day = BigInt(Math.trunc(epochDay));
  const seed = (day * 1103515245n + 12345n) >> 16n;
  const distance = 300 + 100 * Number(seed % 3n);
  const coins = 25 + 5 * Number((seed / 3n) % 4n);
  const fevers = 2 + Number((seed / 7n) % 2n);
  return [
    { goal: 'distance', target: distance, reward: 40 + Math.floor(distance / 10) },
    { goal: 'coins', target: coins, reward: 30 + coins },
    { goal: 'fever', target: fevers, reward: 60 + fevers * 10 },
  ];
}

export class MissionState {
  constructor({ day, missions, distanceMeters = 0, bestRunCoins = 0, feverCount = 0, claimed = [] }) {
    this.day = day;
    this.missions = missions;
    this.distanceMeters = Math.max(0, Math.floor(distanceMeters));
    this.bestRunCoins = Math.max(0, Math.floor(bestRunCoins));
    this.feverCount = Math.max(0, Math.floor(feverCount));
    this.claimed = claimed.slice();
  }

  static forDay(epochDay) {
    return new MissionState({ day: epochDay, missions: dailyMissionsForDay(epochDay) });
  }

  progress(mission) {
    if (mission.goal === 'distance') return this.distanceMeters;
    if (mission.goal === 'coins') return this.bestRunCoins;
    if (mission.goal === 'fever') return this.feverCount;
    return 0;
  }

  isComplete(mission) { return this.progress(mission) >= mission.target; }
  isClaimed(mission) { return this.claimed.includes(mission.goal); }
  claimable() { return this.missions.filter((m) => this.isComplete(m) && !this.isClaimed(m)); }
  isDone() { return this.missions.every((m) => this.isClaimed(m)); }

  applyRun(distance, coins, fevers) {
    return new MissionState({
      day: this.day,
      missions: this.missions,
      distanceMeters: this.distanceMeters + Math.max(0, Math.floor(distance)),
      bestRunCoins: Math.max(this.bestRunCoins, Math.max(0, Math.floor(coins))),
      feverCount: this.feverCount + Math.max(0, Math.floor(fevers)),
      claimed: this.claimed,
    });
  }

  claim(goal) {
    const mission = this.missions.find((m) => m.goal === goal);
    if (!mission) throw new Error('Unknown mission');
    if (!this.isComplete(mission)) throw new Error('Mission is not complete yet');
    if (this.isClaimed(mission)) throw new Error('Mission already claimed');
    const next = new MissionState({
      day: this.day,
      missions: this.missions,
      distanceMeters: this.distanceMeters,
      bestRunCoins: this.bestRunCoins,
      feverCount: this.feverCount,
      claimed: this.claimed.concat(goal),
    });
    return { state: next, reward: mission.reward };
  }
}

/**
 * Local calendar day index matching the Android store: UTC milliseconds plus
 * the local timezone offset divided into 24-hour days. `offsetMinutes` is the
 * value returned by `-new Date().getTimezoneOffset()` (KST = +540).
 */
export function localDayIndex(nowMillis, offsetMinutes) {
  return Math.floor((nowMillis + offsetMinutes * 60000) / DAY_MILLIS);
}

export function riskFreeHydrateMissions(raw, epochDay) {
  if (!raw || typeof raw !== 'object' || raw.day !== epochDay) {
    return MissionState.forDay(epochDay);
  }
  const missions = dailyMissionsForDay(epochDay);
  const claimed = Array.isArray(raw.claimed)
    ? raw.claimed.filter((goal) => missions.some((m) => m.goal === goal))
    : [];
  return new MissionState({
    day: epochDay,
    missions,
    distanceMeters: Number.isFinite(raw.distanceMeters) ? raw.distanceMeters : 0,
    bestRunCoins: Number.isFinite(raw.bestRunCoins) ? raw.bestRunCoins : 0,
    feverCount: Number.isFinite(raw.feverCount) ? raw.feverCount : 0,
    claimed,
  });
}
