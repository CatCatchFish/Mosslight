import {
  checkInStarsEarned,
  checkInTowersEarned,
  claimCheckIn,
  EMPTY_CHECK_IN,
  sanitizeCheckIn,
} from "../content/check-in.ts";
import type { CheckInReward, CheckInState } from "../content/check-in.ts";
import { sanitizeTalents, totalStarsEarned } from "../content/talents.ts";
import type { TalentLevels } from "../content/talents.ts";
import { LOADOUT_LIMIT, validArtisanSelection, validTowerSelection } from "../content/towers.ts";
import { hasOwn } from "../engine/has-own.ts";
import type { ArtisanTowerId, BuildingId } from "../engine/types.ts";
import type { ArtQuality } from "../render/quality.ts";
import { sanitizeReviewPrompts } from "./review.ts";
import type { ReviewPromptStageId } from "./review.ts";

export interface SaveBackend {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
}

export type Rating = 1 | 2 | 3;
export interface SaveData {
  readonly version: 1;
  readonly ratings: Readonly<Record<string, Rating>>;
  readonly landmarks: readonly string[];
  readonly sound: boolean;
  readonly music: boolean;
  readonly ambience: boolean;
  readonly soundVolume: number;
  readonly musicVolume: number;
  readonly artQuality: ArtQuality;
  readonly loadouts: Readonly<Record<string, readonly BuildingId[]>>;
  readonly talents: TalentLevels;
  readonly checkIn: CheckInState;
  readonly seenTowers: readonly BuildingId[];
  readonly reviewPrompts: readonly ReviewPromptStageId[];
  readonly reviewOpened: boolean;
  readonly onboardingDone: boolean;
  readonly firstStageGuideDone: boolean;
  readonly unlockedArtisanTowers: readonly ArtisanTowerId[];
  readonly artisanTrialUsed: readonly ArtisanTowerId[];
  readonly artisanTrialArmed: readonly ArtisanTowerId[];
}

export const GLOBAL_LOADOUT_KEY = "global";

export const SAVE_KEY = "mosslight-expedition.save";
const LEGACY_CAMPAIGN = "emerald-riftwatch.campaign.v1";
const LEGACY_LANDMARKS = "emerald-riftwatch.landmarks.v1";
const DEFAULT_SOUND_VOLUME = 100;
const DEFAULT_MUSIC_VOLUME = 40;

function volumeFrom(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(Math.min(100, Math.max(0, value)))
    : fallback;
}

function parse(value: string | null): unknown {
  try {
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function ratingsFrom(value: unknown): Record<string, Rating> {
  return isObject(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (pair): pair is [string, Rating] =>
            /^[a-z0-9-]{1,48}$/i.test(pair[0]) &&
            [1, 2, 3].some((rating) => rating === pair[1]),
        ),
      )
    : {};
}

function landmarksFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value.filter(
        (id): id is string =>
          typeof id === "string" && /^[a-z0-9-]{1,48}$/i.test(id),
      ),
    ),
  ];
}

function loadoutsFrom(value: unknown): SaveData["loadouts"] {
  if (!isObject(value)) return {};
  const entries: [string, BuildingId[]][] = [];
  for (const [id, selection] of Object.entries(value)) {
    if (!/^[a-z0-9-]{1,48}$/i.test(id)) continue;
    const types = validTowerSelection(selection).slice(0, LOADOUT_LIMIT);
    if (types.length) entries.push([id, types]);
  }
  return Object.fromEntries(entries);
}

const empty = (): SaveData => ({
  version: 1,
  ratings: {},
  landmarks: [],
  sound: true,
  music: true,
  ambience: true,
  soundVolume: DEFAULT_SOUND_VOLUME,
  musicVolume: DEFAULT_MUSIC_VOLUME,
  artQuality: "high",
  loadouts: {},
  talents: {},
  checkIn: { ...EMPTY_CHECK_IN },
  seenTowers: [],
  reviewPrompts: [],
  reviewOpened: false,
  onboardingDone: false,
  firstStageGuideDone: false,
  unlockedArtisanTowers: [],
  artisanTrialUsed: [],
  artisanTrialArmed: [],
});

export class SaveStore {
  private data: SaveData = empty();
  private pending = Promise.resolve();
  private writable = true;
  private readonly backend: SaveBackend;
  private readonly onError: (error: unknown) => void;

  constructor(
    backend: SaveBackend,
    onError: (error: unknown) => void = () => {},
  ) {
    this.backend = backend;
    this.onError = onError;
  }

  get snapshot(): SaveData {
    return this.data;
  }

  async load() {
    try {
      const current = parse(await this.backend.read(SAVE_KEY));
      if (isObject(current) && current.version === 1) {
        const ratings = ratingsFrom(current.ratings);
        const checkIn = sanitizeCheckIn(current.checkIn);
        const totalStars = totalStarsEarned(ratings) + checkInStarsEarned(checkIn);
        const unlockedArtisanTowers = validArtisanSelection([
          ...(Array.isArray(current.unlockedArtisanTowers) ? current.unlockedArtisanTowers : []),
          ...checkInTowersEarned(checkIn),
        ]);
        const unlockedArtisanSet = new Set<ArtisanTowerId>(unlockedArtisanTowers);
        this.data = {
          version: 1,
          ratings,
          landmarks: landmarksFrom(current.landmarks),
          sound: current.sound !== false,
          music: current.music !== false,
          ambience: current.ambience !== false,
          soundVolume: volumeFrom(current.soundVolume, DEFAULT_SOUND_VOLUME),
          musicVolume: volumeFrom(current.musicVolume, DEFAULT_MUSIC_VOLUME),
          artQuality: current.artQuality === "low" ? "low" : "high",
          loadouts: loadoutsFrom(current.loadouts),
          talents: sanitizeTalents(current.talents, totalStars),
          checkIn,
          seenTowers: validTowerSelection(current.seenTowers),
          reviewPrompts: sanitizeReviewPrompts(current.reviewPrompts),
          reviewOpened: current.reviewOpened === true,
          onboardingDone:
            current.onboardingDone === true || Object.keys(ratings).length > 0,
          firstStageGuideDone:
            current.firstStageGuideDone === true ||
            current.onboardingDone === true ||
            Object.keys(ratings).length > 0,
          unlockedArtisanTowers,
          artisanTrialUsed: validArtisanSelection(current.artisanTrialUsed),
          artisanTrialArmed: validArtisanSelection(current.artisanTrialArmed).filter(
            (id) => !unlockedArtisanSet.has(id),
          ),
        };
        return;
      }
      if (
        isObject(current) &&
        typeof current.version === "number" &&
        current.version > 1
      ) {
        this.writable = false;
        this.onError(
          new Error("Save data requires a newer version of the game."),
        );
        return;
      }
      const [ratings, landmarks] = await Promise.all([
        this.backend.read(LEGACY_CAMPAIGN),
        this.backend.read(LEGACY_LANDMARKS),
      ]);
      const migratedRatings = ratingsFrom(parse(ratings));
      this.data = {
        ...empty(),
        ratings: migratedRatings,
        landmarks: landmarksFrom(parse(landmarks)),
        onboardingDone: Object.keys(migratedRatings).length > 0,
        firstStageGuideDone: Object.keys(migratedRatings).length > 0,
      };
      if (Object.keys(this.data.ratings).length || this.data.landmarks.length)
        await this.flush();
    } catch (error) {
      this.onError(error);
    }
  }

  recordClear(level: string, rating: Rating) {
    if ((this.data.ratings[level] ?? 0) >= rating) return;
    this.data = {
      ...this.data,
      ratings: { ...this.data.ratings, [level]: rating },
    };
    void this.flush();
  }

  discover(id: string) {
    if (this.data.landmarks.includes(id)) return;
    this.data = { ...this.data, landmarks: [...this.data.landmarks, id] };
    void this.flush();
  }

  setSound(sound: boolean) {
    if (this.data.sound === sound) return;
    this.data = { ...this.data, sound };
    void this.flush();
  }

  setMusic(music: boolean) {
    if (this.data.music === music) return;
    this.data = { ...this.data, music };
    void this.flush();
  }

  setAmbience(ambience: boolean) {
    if (this.data.ambience === ambience) return;
    this.data = { ...this.data, ambience };
    void this.flush();
  }

  setVolume(key: "soundVolume" | "musicVolume", value: number) {
    const volume = volumeFrom(value, this.data[key]);
    if (this.data[key] === volume) return;
    this.data = { ...this.data, [key]: volume };
    void this.flush();
  }

  setArtQuality(artQuality: ArtQuality) {
    if (this.data.artQuality === artQuality) return;
    this.data = { ...this.data, artQuality };
    void this.flush();
  }

  setLoadout(level: string, selection: readonly BuildingId[]) {
    if (!/^[a-z0-9-]{1,48}$/i.test(level)) return;
    const types = validTowerSelection(selection).slice(0, LOADOUT_LIMIT);
    const previous = hasOwn(this.data.loadouts, level)
      ? this.data.loadouts[level]
      : [];
    if (!types.length || types.join() === previous.join()) return;
    this.data = { ...this.data, loadouts: { ...this.data.loadouts, [level]: types } };
    void this.flush();
  }

  get globalLoadout(): readonly BuildingId[] {
    return this.data.loadouts[GLOBAL_LOADOUT_KEY] ?? [];
  }

  setGlobalLoadout(selection: readonly BuildingId[]) {
    this.setLoadout(GLOBAL_LOADOUT_KEY, selection);
  }

  totalStars(): number {
    return totalStarsEarned(this.data.ratings) + checkInStarsEarned(this.data.checkIn);
  }

  checkInStars(): number {
    return checkInStarsEarned(this.data.checkIn);
  }

  claimDailyCheckIn(now: Date = new Date()): CheckInReward | null {
    const result = claimCheckIn(this.data.checkIn, now);
    if (!result) return null;
    const rewardTower = result.reward.tower;
    const nextUnlocked =
      rewardTower && !this.data.unlockedArtisanTowers.includes(rewardTower)
        ? [...this.data.unlockedArtisanTowers, rewardTower]
        : this.data.unlockedArtisanTowers;
    const nextArmed = rewardTower
      ? this.data.artisanTrialArmed.filter((item) => item !== rewardTower)
      : this.data.artisanTrialArmed;
    this.data = {
      ...this.data,
      checkIn: result.nextState,
      unlockedArtisanTowers: nextUnlocked,
      artisanTrialArmed: nextArmed,
    };
    void this.flush();
    return result.reward;
  }

  setTalents(talents: TalentLevels) {
    const clean = sanitizeTalents(talents, this.totalStars());
    this.data = { ...this.data, talents: clean };
    void this.flush();
  }

  markTowersSeen(towers: readonly BuildingId[]) {
    const merged = validTowerSelection([...this.data.seenTowers, ...towers]);
    if (merged.length === this.data.seenTowers.length) return;
    this.data = { ...this.data, seenTowers: merged };
    void this.flush();
  }

  markReviewPrompted(stageId: ReviewPromptStageId) {
    if (this.data.reviewPrompts.includes(stageId)) return;
    this.data = {
      ...this.data,
      reviewPrompts: [...this.data.reviewPrompts, stageId],
    };
    void this.flush();
  }

  markReviewOpened() {
    if (this.data.reviewOpened) return;
    this.data = { ...this.data, reviewOpened: true };
    void this.flush();
  }

  markOnboardingDone() {
    if (this.data.onboardingDone) return;
    this.data = { ...this.data, onboardingDone: true };
    void this.flush();
  }

  markFirstStageGuideDone() {
    if (this.data.firstStageGuideDone) return;
    this.data = { ...this.data, firstStageGuideDone: true };
    void this.flush();
  }

  availableArtisanTowers(): ArtisanTowerId[] {
    return validArtisanSelection([
      ...this.data.unlockedArtisanTowers,
      ...this.data.artisanTrialArmed,
    ]);
  }

  unlockArtisanTower(id: ArtisanTowerId) {
    if (this.data.unlockedArtisanTowers.includes(id)) return;
    this.data = {
      ...this.data,
      unlockedArtisanTowers: [...this.data.unlockedArtisanTowers, id],
      artisanTrialArmed: this.data.artisanTrialArmed.filter((item) => item !== id),
    };
    void this.flush();
  }

  armArtisanTrial(id: ArtisanTowerId, options?: { allowRepeat?: boolean }): boolean {
    if (
      this.data.unlockedArtisanTowers.includes(id) ||
      this.data.artisanTrialArmed.includes(id) ||
      (!options?.allowRepeat && this.data.artisanTrialUsed.includes(id))
    ) {
      return false;
    }
    this.data = {
      ...this.data,
      artisanTrialArmed: [...this.data.artisanTrialArmed, id],
    };
    void this.flush();
    return true;
  }

  consumeArtisanTrials(usedInBattle: readonly BuildingId[]) {
    const toConsume = this.data.artisanTrialArmed.filter((id) => usedInBattle.includes(id));
    if (!toConsume.length) return;
    const consumedSet = new Set<ArtisanTowerId>(toConsume);
    const nextArmed = this.data.artisanTrialArmed.filter((id) => !consumedSet.has(id));
    const nextUsed = validArtisanSelection([...this.data.artisanTrialUsed, ...toConsume]);
    const cleanedLoadouts: Record<string, readonly BuildingId[]> = {};
    for (const [key, list] of Object.entries(this.data.loadouts)) {
      const filtered = list.filter(
        (item) => !consumedSet.has(item as ArtisanTowerId) || this.data.unlockedArtisanTowers.includes(item as ArtisanTowerId),
      );
      if (filtered.length) cleanedLoadouts[key] = filtered;
    }
    this.data = {
      ...this.data,
      artisanTrialArmed: nextArmed,
      artisanTrialUsed: nextUsed,
      loadouts: cleanedLoadouts,
    };
    void this.flush();
  }

  async settled() {
    await this.pending;
  }

  private flush() {
    if (!this.writable) return this.pending;
    const value = JSON.stringify(this.data);
    this.pending = this.pending
      .then(() => this.backend.write(SAVE_KEY, value))
      .catch((error) => this.onError(error));
    return this.pending;
  }
}

