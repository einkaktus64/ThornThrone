import type { CardId } from '../data/cards';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private musicEnabled = true;
  private musicTimerId: number | null = null;
  private musicStep = 0;
  private musicOvertime = false;
  private musicPlaying = false;
  private chestNodes = new Set<AudioScheduledSourceNode>();

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stopChestAudio();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (!enabled) {
      this.stopMusicLoopTimer();
    } else if (this.musicPlaying) {
      this.startMusicLoopTimer();
    }
  }

  isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  startMusic(overtime = false): void {
    this.musicPlaying = true;
    this.musicOvertime = overtime;
    if (this.musicEnabled) {
      this.startMusicLoopTimer();
    }
  }

  setMusicIntensity(overtime: boolean): void {
    if (this.musicOvertime === overtime) return;
    this.musicOvertime = overtime;
    if (this.musicPlaying && this.musicEnabled) {
      this.stopMusicLoopTimer();
      this.startMusicLoopTimer();
    }
  }

  stopMusic(): void {
    this.musicPlaying = false;
    this.stopMusicLoopTimer();
  }

  private stopMusicLoopTimer(): void {
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  private startMusicLoopTimer(): void {
    if (typeof window === 'undefined') return;
    this.stopMusicLoopTimer();
    // 112 BPM regular -> ~268ms per eighth note; 138 BPM overtime -> ~217ms per eighth note
    const stepMs = this.musicOvertime ? 215 : 270;
    this.playMusicBeat();
    this.musicTimerId = window.setInterval(() => {
      if (!this.musicEnabled || !this.musicPlaying) return;
      this.playMusicBeat();
    }, stepMs);
  }

  private ensureMusicContext(): AudioContext | null {
    if (!this.musicEnabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playMusicBeat(): void {
    const ctx = this.ensureMusicContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const step = this.musicStep % 16;
    this.musicStep = (this.musicStep + 1) % 16;

    // Desert Phrygian-dominant pattern rooted on D3 (146.8 Hz)
    const bassPattern = [146.8, 0, 146.8, 0, 155.6, 0, 146.8, 0, 130.8, 0, 146.8, 0, 185.0, 0, 155.6, 0];
    const oudPattern = [
      293.7, 311.1, 370.0, 392.0, 440.0, 392.0, 370.0, 311.1,
      293.7, 370.0, 440.0, 466.2, 587.3, 466.2, 440.0, 370.0,
    ];
    const overtimeLead = [587.3, 0, 622.3, 587.3, 740.0, 0, 698.5, 587.3, 587.3, 0, 740.0, 784.0, 880.0, 0, 740.0, 622.3];

    const bass = bassPattern[step];
    if (bass > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = this.musicOvertime ? 'sawtooth' : 'triangle';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.musicOvertime ? 520 : 340, now);
      osc.frequency.setValueAtTime(bass, now);
      gain.gain.setValueAtTime(this.musicOvertime ? 0.045 : 0.036, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.21);
    }

    // Pluck oud arp every step (brighter & slightly louder in overtime)
    const note = oudPattern[step];
    if (this.musicOvertime || step % 2 === 0 || step === 15) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note, now);
      gain.gain.setValueAtTime(this.musicOvertime ? 0.028 : 0.02, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    // Lead melody line during overtime
    if (this.musicOvertime) {
      const lead = overtimeLead[step];
      if (lead > 0) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(lead, now);
        gain.gain.setValueAtTime(0.024, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.19);
      }
    }

    // Soft hand-drum kick on beats 0, 4, 8, 12 (+ extra syncopation in overtime)
    if (step % 4 === 0 || (this.musicOvertime && (step === 6 || step === 14))) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(this.musicOvertime ? 118 : 96, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.09);
      kGain.gain.setValueAtTime(this.musicOvertime ? 0.055 : 0.038, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      kick.connect(kGain).connect(ctx.destination);
      kick.start(now);
      kick.stop(now + 0.12);
    }
  }

  stopChestAudio(): void {
    for (const node of this.chestNodes) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
    }
    this.chestNodes.clear();
  }

  private trackChestNode(node: AudioScheduledSourceNode): void {
    this.chestNodes.add(node);
    node.onended = () => {
      this.chestNodes.delete(node);
    };
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.05);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playDeploy(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.11);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playHit(heavy: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const pitchJitter = 0.92 + Math.random() * 0.16;
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime((heavy ? 165 : 290) * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + (heavy ? 0.12 : 0.06));
    gain.gain.setValueAtTime(heavy ? 0.11 : 0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.13 : 0.07));
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playSpell(cardId: CardId): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (cardId === 'oasis_spring') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.25);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    } else if (cardId === 'desert_bolt') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.28);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    }

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playTowerDown(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [150, 110, 75];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now + idx * 0.08);
      osc.frequency.exponentialRampToValueAtTime(42, now + idx * 0.08 + 0.22);
      gain.gain.setValueAtTime(0.15, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.25);
    });
  }

  playOvertime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [330, 440, 554].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.11, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.25);
    });
  }

  playMatchEnd(won: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = won ? [392, 494, 587, 784] : [330, 294, 247, 196];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.12, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.3);
    });
  }

  playChestDrop(tier: 'wooden' | 'gold' | 'mythic' = 'wooden'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const weight = tier === 'mythic' ? 1.35 : tier === 'gold' ? 1.15 : 0.95;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(tier === 'mythic' ? 115 : 135, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.28 * weight);
    subGain.gain.setValueAtTime(Math.min(0.32, 0.22 * weight), now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32 * weight);
    sub.connect(subGain).connect(ctx.destination);
    this.trackChestNode(sub);
    sub.start(now);
    sub.stop(now + 0.34 * weight);

    // Dust puff noise
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.24);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(tier === 'mythic' ? 520 : 680, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.22);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11 * weight, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    this.trackChestNode(noise);
    noise.start(now);
    noise.stop(now + 0.24);
  }

  playChestTap(step = 1, tier: 'wooden' | 'gold' | 'mythic' = 'wooden'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const s = Math.max(1, Math.min(3, step));
    const tierBoost = tier === 'mythic' ? 1.18 : tier === 'gold' ? 1.08 : 1;
    const baseFreq = (195 + (s - 1) * 95) * tierBoost;

    // Wooden/metallic knock
    const knock = ctx.createOscillator();
    const knockGain = ctx.createGain();
    knock.type = s === 3 ? 'sawtooth' : 'triangle';
    knock.frequency.setValueAtTime(baseFreq, now);
    knock.frequency.exponentialRampToValueAtTime(baseFreq * (1.42 + s * 0.12), now + 0.1 + s * 0.02);
    knockGain.gain.setValueAtTime(0.11 + s * 0.03, now);
    knockGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14 + s * 0.04);
    knock.connect(knockGain).connect(ctx.destination);
    this.trackChestNode(knock);
    knock.start(now);
    knock.stop(now + 0.19 + s * 0.04);

    // Rising crystal ping showing internal light cracks
    const ping = ctx.createOscillator();
    const pingGain = ctx.createGain();
    ping.type = 'sine';
    const pingFreq = (380 + (s - 1) * 190) * tierBoost;
    ping.frequency.setValueAtTime(pingFreq, now + 0.02);
    ping.frequency.exponentialRampToValueAtTime(pingFreq * 1.25, now + 0.22);
    pingGain.gain.setValueAtTime(0.06 + s * 0.025, now + 0.02);
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24 + s * 0.05);
    ping.connect(pingGain).connect(ctx.destination);
    this.trackChestNode(ping);
    ping.start(now + 0.02);
    ping.stop(now + 0.3 + s * 0.05);
  }

  playChestChargeHum(tier: 'wooden' | 'gold' | 'mythic' = 'wooden', durationSec = 0.32): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tier === 'mythic' ? 'sawtooth' : 'sine';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(tier === 'mythic' ? 1400 : 880, now + durationSec);
    osc.frequency.setValueAtTime(tier === 'mythic' ? 92 : 130, now);
    osc.frequency.exponentialRampToValueAtTime(tier === 'mythic' ? 320 : 280, now + durationSec);
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(tier === 'mythic' ? 0.14 : 0.09, now + durationSec * 0.9);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec + 0.04);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    this.trackChestNode(osc);
    osc.start(now);
    osc.stop(now + durationSec + 0.05);
  }

  playChestOpen(tier: 'wooden' | 'gold' | 'mythic' = 'wooden'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const power = tier === 'mythic' ? 1.45 : tier === 'gold' ? 1.18 : 0.92;

    // Deep impact thud on lid burst
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(tier === 'mythic' ? 165 : 140, now);
    thud.frequency.exponentialRampToValueAtTime(tier === 'mythic' ? 28 : 42, now + 0.34 * power);
    thudGain.gain.setValueAtTime(Math.min(0.32, 0.2 * power), now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38 * power);
    thud.connect(thudGain).connect(ctx.destination);
    this.trackChestNode(thud);
    thud.start(now);
    thud.stop(now + 0.4 * power);

    // Burst air/confetti whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, tier === 'mythic' ? 0.65 : 0.35);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(tier === 'mythic' ? 2600 : 1800, now + 0.28);
    filter.Q.value = 0.8;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(tier === 'mythic' ? 0.16 : 0.09, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (tier === 'mythic' ? 0.6 : 0.32));
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    this.trackChestNode(noise);
    noise.start(now);
    noise.stop(now + (tier === 'mythic' ? 0.64 : 0.34));

    // Rising chest shimmer fanfare
    const notes =
      tier === 'mythic'
        ? [196, 262, 330, 392, 523, 659, 784, 1046, 1318]
        : tier === 'gold'
          ? [247, 330, 440, 554, 659, 880]
          : [220, 294, 392, 523];
    const stepDelay = tier === 'mythic' ? 0.065 : tier === 'gold' ? 0.055 : 0.05;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i >= notes.length - 2 ? 'sine' : 'triangle';
      const t = now + 0.04 + i * stepDelay;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(tier === 'mythic' ? 0.12 : tier === 'gold' ? 0.1 : 0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (tier === 'mythic' ? 0.55 : 0.3));
      osc.connect(gain).connect(ctx.destination);
      this.trackChestNode(osc);
      osc.start(t);
      osc.stop(t + (tier === 'mythic' ? 0.58 : 0.32));
    });
  }

  playHeartbeat(intensity = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.min(0.32, 0.18 * intensity);
    // "Lub"
    const lub = ctx.createOscillator();
    const lubGain = ctx.createGain();
    lub.type = 'sine';
    lub.frequency.setValueAtTime(78, now);
    lub.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    lubGain.gain.setValueAtTime(vol, now);
    lubGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    lub.connect(lubGain).connect(ctx.destination);
    this.trackChestNode(lub);
    lub.start(now);
    lub.stop(now + 0.18);

    // "Dub"
    const dub = ctx.createOscillator();
    const dubGain = ctx.createGain();
    dub.type = 'sine';
    dub.frequency.setValueAtTime(64, now + 0.22);
    dub.frequency.exponentialRampToValueAtTime(34, now + 0.36);
    dubGain.gain.setValueAtTime(vol * 0.72, now + 0.22);
    dubGain.gain.exponentialRampToValueAtTime(0.001, now + 0.39);
    dub.connect(dubGain).connect(ctx.destination);
    this.trackChestNode(dub);
    dub.start(now + 0.22);
    dub.stop(now + 0.4);
  }

  playEpicBolt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.28);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.25);
    filter.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    this.trackChestNode(noise);
    noise.start(now);
    noise.stop(now + 0.28);

    const zap = ctx.createOscillator();
    const zapGain = ctx.createGain();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(620, now);
    zap.frequency.exponentialRampToValueAtTime(95, now + 0.22);
    zapGain.gain.setValueAtTime(0.08, now);
    zapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    zap.connect(zapGain).connect(ctx.destination);
    this.trackChestNode(zap);
    zap.start(now);
    zap.stop(now + 0.25);
  }

  playMythicBuild(durationSec = 1.4): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [130.8, 196.0, 261.6];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.94, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.05, now + durationSec);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(190, now);
      filter.frequency.exponentialRampToValueAtTime(1800, now + durationSec);
      gain.gain.setValueAtTime(0.005, now);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.08 : 0.06, now + durationSec * 0.92);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec + 0.08);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      this.trackChestNode(osc);
      osc.start(now);
      osc.stop(now + durationSec + 0.1);
    });
  }

  playMythicFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Grand brassy chord swell + triumphant arpeggio
    const chord = [261.6, 329.6, 392.0, 523.3];
    chord.forEach((f) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(600, now + 1.15);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      this.trackChestNode(osc);
      osc.start(now);
      osc.stop(now + 1.24);
    });

    const melody = [523.3, 659.3, 784.0, 1046.5, 1318.5, 1568.0];
    melody.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.09;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain).connect(ctx.destination);
      this.trackChestNode(osc);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  playCardFlip(rarity: 'common' | 'rare' | 'epic' | 'mythic' = 'common'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.14);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(rarity === 'mythic' ? 1600 : 1200, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.13);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    this.trackChestNode(noise);
    noise.start(now);
    noise.stop(now + 0.15);
  }

  playCardReveal(rarity: 'common' | 'rare' | 'epic' | 'mythic'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const seq =
      rarity === 'mythic'
        ? [523, 659, 784, 1046, 1318, 1568]
        : rarity === 'epic'
          ? [392, 466, 587, 784, 932]
          : rarity === 'rare'
            ? [392, 494, 587, 784]
            : [349, 440];
    const step = rarity === 'mythic' ? 0.065 : rarity === 'epic' ? 0.058 : 0.05;
    seq.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = rarity === 'mythic' || rarity === 'epic' ? 'sine' : 'triangle';
      const t = now + i * step;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(rarity === 'mythic' ? 0.14 : rarity === 'epic' ? 0.12 : 0.095, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (rarity === 'mythic' ? 0.55 : rarity === 'epic' ? 0.38 : 0.24));
      osc.connect(gain).connect(ctx.destination);
      this.trackChestNode(osc);
      osc.start(t);
      osc.stop(t + (rarity === 'mythic' ? 0.58 : rarity === 'epic' ? 0.4 : 0.26));
    });
  }

  playConfettiPop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523, 659, 784, 1046].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.04;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain).connect(ctx.destination);
      this.trackChestNode(osc);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  playUpgrade(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [330, 494, 659, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.065);
      gain.gain.setValueAtTime(0.11, now + i * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.065 + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.26);
    });
  }
}
