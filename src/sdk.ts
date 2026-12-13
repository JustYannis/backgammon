// Anbindung an das CrazyGames SDK v3 (Werbung, Konto, Daten, Mehrspieler-Einladungen). Ohne SDK (eigene Seite, Artefakt) sind alle Aufrufe leer.
// Das Script-Tag kommt nur in den CrazyGames-Build (npm run build:crazygames).

/* eslint-disable @typescript-eslint/no-explicit-any */
type Env = 'none' | 'local' | 'crazygames';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Placement = 'rewarded' | 'midroll';

/**
 * Darf diese Werbeart laut SDK überhaupt laufen? Im Basic Launch, für Bots, Kinderkonten usw. nicht.
 * Fehlen die Angaben (ältere SDK-Fassung), wird es einfach versucht.
 */
function sdkAllows(info: unknown, p: Placement): boolean {
  if (!info || typeof info !== 'object') return true;
  const i = info as Record<string, unknown> & { adsAllowedByPlacement?: Record<string, { allowed?: unknown }> };
  const byPl = i.adsAllowedByPlacement?.[p];
  if (byPl && typeof byPl.allowed === 'boolean') return byPl.allowed;
  if (i.isBot || i.isKids) return false;
  if (i.launchFlow === 'basic') return false;
  if (p === 'rewarded' && i.disableRewardedAds) return false;
  if (p === 'midroll' && i.disableMidgameAds) return false;
  return true;
}

class Platform {
  env: Env = 'none';
  /** Plattform verlangt Stille (Einstellung muteAudio). */
  muted = false;
  adPlaying = false;
  onMuteChange: (() => void) | null = null;
  private sdk: any = null;
  private inGameplay = false;
  private dataOk = true;
  private initPromise: Promise<void> | null = null;
  private allow = { rewarded: false, midgame: false };
  /** Nach einem Fehlschlag eine Weile keinen Video-Knopf anbieten. */
  private rewardedPauseUntil = 0;
  /** Plattform verlangt: kein Chat (Einstellung disableChat). Betrifft die Schnell-Emotes. */
  chatOff = false;
  onChatChange: (() => void) | null = null;
  private roomNext: { roomId: string; isJoinable: boolean; inviteParams?: Record<string, string> } | null = null;
  private roomT = 0;
  private roomLast = -1e9;
  private roomShared = false;

  /** Gibt es gerade Belohnungs-Videos? Nur dann darf ein Knopf wie "Double it" erscheinen. */
  get canReward() {
    return !!this.sdk && this.allow.rewarded && performance.now() >= this.rewardedPauseUntil;
  }

  get active() {
    return this.sdk !== null;
  }

  init(): Promise<void> {
    this.initPromise ??= this.doInit();
    return this.initPromise;
  }

  private async doInit() {
    const SDK = (window as any).CrazyGames?.SDK;
    if (!SDK) return;
    try {
      // auf fremden Seiten wartet init() 7 s und deaktiviert sich dann: nicht länger warten als nötig
      await Promise.race([SDK.init(), wait(8000)]);
      const env = SDK.environment;
      if (env !== 'local' && env !== 'crazygames') return;
      this.env = env;
      this.sdk = SDK;
      this.muted = !!SDK.game?.settings?.muteAudio;
      this.chatOff = !!SDK.game?.settings?.disableChat;
      let info: unknown = null;
      try {
        info = SDK.ad?.initInfo ?? null;
      } catch {
        /* ältere SDK-Fassung */
      }
      this.allow = { rewarded: sdkAllows(info, 'rewarded'), midgame: sdkAllows(info, 'midroll') };
      // mit Adblocker gibt es keine Videos, also auch keinen Knopf dafür
      if (this.allow.rewarded) {
        Promise.resolve(SDK.ad?.hasAdblock?.())
          .then((blocked) => {
            if (blocked) this.allow.rewarded = false;
          })
          .catch(() => {});
      }
      SDK.game?.addSettingsChangeListener?.((s: { muteAudio?: boolean; disableChat?: boolean }) => {
        this.muted = !!s.muteAudio;
        this.onMuteChange?.();
        if (typeof s.disableChat === 'boolean' && s.disableChat !== this.chatOff) {
          this.chatOff = s.disableChat;
          this.onChatChange?.();
        }
      });
    } catch (e) {
      console.warn('CrazyGames SDK not available', e);
    }
  }

  private call(fn: () => void) {
    if (!this.sdk) return;
    try {
      fn();
    } catch (e) {
      console.warn('SDK call failed', e);
    }
  }

  /** 'desktop' | 'tablet' | 'mobile', oder null ohne SDK. */
  deviceType(): string | null {
    try {
      return this.sdk?.user?.systemInfo?.device?.type ?? null;
    } catch {
      return null;
    }
  }

  loadingStart() { this.call(() => this.sdk.game.loadingStart()); }
  loadingStop() { this.call(() => this.sdk.game.loadingStop()); }
  happytime() { this.call(() => this.sdk.game.happytime()); }

  gameplayStart() {
    if (this.inGameplay || this.adPlaying) return;
    this.inGameplay = true;
    this.call(() => this.sdk.game.gameplayStart());
  }

  gameplayStop() {
    if (!this.inGameplay) return;
    this.inGameplay = false;
    this.call(() => this.sdk.game.gameplayStop());
  }

  /** Werbung zeigen. Liefert true, wenn sie bis zum Ende lief. */
  private ad(kind: 'midgame' | 'rewarded'): Promise<boolean> {
    if (!this.sdk || this.adPlaying) return Promise.resolve(false);
    if (kind === 'rewarded' ? !this.allow.rewarded : !this.allow.midgame) return Promise.resolve(false);
    const wasPlaying = this.inGameplay;
    return new Promise((resolve) => {
      let done = false;
      const end = (ok: boolean) => {
        if (done) return;
        done = true;
        this.adPlaying = false;
        this.onMuteChange?.();
        if (wasPlaying) this.gameplayStart();
        resolve(ok);
      };
      try {
        this.sdk.ad.requestAd(kind, {
          adStarted: () => {
            this.gameplayStop();
            this.adPlaying = true;
            this.onMuteChange?.();
          },
          adFinished: () => end(true),
          adError: (err: unknown) => {
            console.info('ad not shown', err);
            const code = (err as { code?: string } | null)?.code;
            if (code === 'adsDisabled' || code === 'adblock') {
              // gibt es in dieser Sitzung nicht: Knöpfe dauerhaft weg
              if (kind === 'rewarded') this.allow.rewarded = false;
              else this.allow.midgame = false;
            } else if (kind === 'rewarded') {
              this.rewardedPauseUntil = performance.now() + 90_000;
            }
            end(false);
          },
        });
      } catch (e) {
        console.warn('requestAd failed', e);
        end(false);
      }
    });
  }

  midgame() { return this.ad('midgame'); }
  rewarded() { return this.ad('rewarded'); }

  /** Spielstand über das Data-Modul (nur wenn es im Portal eingeschaltet ist). */
  dataGet(key: string): string | null {
    if (!this.sdk || !this.dataOk) return null;
    try {
      const v = this.sdk.data.getItem(key);
      return typeof v === 'string' ? v : null;
    } catch {
      this.dataOk = false;
      return null;
    }
  }

  /** CrazyGames-Konto: Name des angemeldeten Spielers oder null (Gast, kein SDK). */
  async userName(): Promise<string | null> {
    const u = this.sdk?.user;
    if (!u || u.isUserAccountAvailable === false) return null;
    try {
      return (await u.getUser())?.username ?? null;
    } catch {
      return null;
    }
  }

  /** Anmelde-Nachweis für den Bestenlisten-Server (nur angemeldete Spieler). */
  async userToken(): Promise<string | null> {
    const u = this.sdk?.user;
    if (!u || u.isUserAccountAvailable === false) return null;
    try {
      return await u.getUserToken({ signingKeyType: 'IN_GAME_AUTH' });
    } catch {
      return null;
    }
  }

  /** Spieler meldet sich bei CrazyGames an oder ab. */
  onAuth(fn: (name: string | null) => void) {
    try {
      this.sdk?.user?.addAuthListener?.((u: { username?: string } | null) => fn(u?.username ?? null));
    } catch {
      /* alte SDK-Fassung */
    }
  }

  /** Mehrspieler: Einladungslink zu einem Raum (CrazyGames), sonst null */
  inviteLink(params: Record<string, string>): string | null {
    if (!this.sdk) return null;
    try {
      const l = this.sdk.game.inviteLink(params);
      return typeof l === 'string' ? l : null;
    } catch {
      return null;
    }
  }

  showInviteButton(params: Record<string, string>) {
    this.call(() => this.sdk.game.showInviteButton(params));
  }

  hideInviteButton() {
    this.call(() => this.sdk.game.hideInviteButton());
  }

  /** Parameter aus einem Einladungslink (CrazyGames oder ?room= in der Adresse) */
  inviteParam(name: string): string | null {
    try {
      const v = this.sdk?.game?.getInviteParam?.(name);
      if (typeof v === 'string' && v) return v;
    } catch {
      /* alte SDK-Fassung */
    }
    try {
      return new URLSearchParams(location.search).get(name);
    } catch {
      return null;
    }
  }

  /**
   * Raum an CrazyGames melden, damit Freunde über die CrazyGames-Leiste beitreten oder eingeladen werden können.
   * Das SDK wirft bei mehr als einem Aufruf je 250 ms: darum höchstens alle 300 ms, der letzte Stand gewinnt.
   */
  updateRoom(r: { roomId: string; isJoinable: boolean; inviteParams?: Record<string, string> }) {
    if (!this.sdk?.game?.updateRoom) return;
    this.roomNext = r;
    const due = this.roomLast + 300 - performance.now();
    if (due > 0) {
      if (!this.roomT) this.roomT = window.setTimeout(() => this.flushRoom(), due);
      return;
    }
    this.flushRoom();
  }

  private flushRoom() {
    this.roomT = 0;
    const r = this.roomNext;
    if (!r) return;
    this.roomNext = null;
    this.roomLast = performance.now();
    this.roomShared = true;
    this.call(() => this.sdk.game.updateRoom(r.isJoinable && r.inviteParams ? r : { roomId: r.roomId, isJoinable: false }));
  }

  /** Spieler hat den Raum verlassen (Menü, Fehler, anderer Raum). */
  leftRoom() {
    if (this.roomT) clearTimeout(this.roomT);
    this.roomT = 0;
    this.roomNext = null;
    if (!this.roomShared || !this.sdk?.game?.leftRoom) return;
    this.roomShared = false;
    this.call(() => this.sdk.game.leftRoom());
  }

  /** Freund tritt über CrazyGames (Einladung, Freunde-Leiste) bei, während das Spiel schon läuft. */
  onJoinRoom(fn: (params: Record<string, string>) => void) {
    this.call(() =>
      this.sdk.game.addJoinRoomListener?.((p: unknown) => {
        const out: Record<string, string> = {};
        if (p && typeof p === 'object') for (const [k, v] of Object.entries(p)) if (v != null) out[k] = String(v);
        fn(out);
      }),
    );
  }

  /** Spiel wurde über "Mit Freunden spielen" gestartet: sofort einen privaten Raum öffnen */
  get instantMultiplayer(): boolean {
    try {
      return !!this.sdk?.game?.isInstantMultiplayer;
    } catch {
      return false;
    }
  }

  dataSet(key: string, value: string) {
    if (!this.sdk || !this.dataOk) return;
    try {
      this.sdk.data.setItem(key, value);
    } catch {
      this.dataOk = false;
    }
  }
}

export const platform = new Platform();
