/**
 * Real-time stateful WSOLA + Cubic Resampler pitch & vocal-tract formant shifter
 * for 24 kHz mono Float32 PCM streams.
 *
 * Shifts pitch and vocal-tract formants cleanly (e.g. turning an adult voice
 * into a genuine child girl or child boy timbre) WITHOUT speeding up speech,
 * maintaining 1.0x natural calm speaking cadence and zero click boundaries
 * across streaming PCM chunks.
 */
export class PitchShifter24k {
  private readonly pitchRatio: number;
  private readonly winSize = 960; // 40ms @ 24kHz
  private readonly synHop = 240; // 10ms @ 24kHz (4x periodic Hann overlap = constant 2.0)
  private readonly searchRange = 144; // +/- 6ms waveform phase alignment window
  private readonly matchLen = 192; // 8ms correlation match length
  private readonly hann: Float32Array;

  private inBuf: Float32Array = new Float32Array(0);
  private inPos = 0;

  private outOverlap: Float32Array;
  private hasPrevCont = false;
  private prevCont: Float32Array;

  // Stretched stream pending resampling
  private stretchedBuf: Float32Array = new Float32Array(0);
  private resamplePos = 0;

  constructor(pitchRatio: number) {
    this.pitchRatio = Math.max(0.65, Math.min(1.9, pitchRatio));
    this.hann = new Float32Array(this.winSize);
    for (let i = 0; i < this.winSize; i++) {
      this.hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / this.winSize));
    }
    this.outOverlap = new Float32Array(this.winSize);
    this.prevCont = new Float32Array(this.matchLen);
  }

  public reset(): void {
    this.inBuf = new Float32Array(0);
    this.inPos = 0;
    this.outOverlap.fill(0);
    this.hasPrevCont = false;
    this.prevCont.fill(0);
    this.stretchedBuf = new Float32Array(0);
    this.resamplePos = 0;
  }

  public process(input: Float32Array): Float32Array {
    if (input.length === 0) return new Float32Array(0);
    if (Math.abs(this.pitchRatio - 1.0) < 0.01) {
      return input;
    }

    // Append input chunk to persistent input buffer
    const mergedIn = new Float32Array(this.inBuf.length + input.length);
    mergedIn.set(this.inBuf, 0);
    mergedIn.set(input, this.inBuf.length);
    this.inBuf = mergedIn;

    const stretch = this.pitchRatio;
    const analysisHop = this.synHop / stretch;
    const minNeededAhead = this.winSize + this.searchRange + 4;

    const producedStretched: Float32Array[] = [];

    while (Math.round(this.inPos) + minNeededAhead <= this.inBuf.length) {
      const nom = Math.round(this.inPos);
      const minDelta = Math.max(-this.searchRange, -nom);
      const maxDelta = Math.min(this.searchRange, this.inBuf.length - this.winSize - nom);

      let bestDelta = 0;
      if (this.hasPrevCont && maxDelta >= minDelta) {
        let bestCorr = -Infinity;
        for (let d = minDelta; d <= maxDelta; d++) {
          const candStart = nom + d;
          let dot = 0;
          let energy = 1e-9;
          for (let i = 0; i < this.matchLen; i += 2) {
            const s = this.inBuf[candStart + i];
            dot += s * this.prevCont[i];
            energy += s * s;
          }
          const score = dot / Math.sqrt(energy);
          if (score > bestCorr) {
            bestCorr = score;
            bestDelta = d;
          }
        }
      }

      const bestPos = nom + bestDelta;

      // Overlap-add Hann-windowed grain (4x overlap of periodic Hann sums to 2.0 => * 0.5)
      for (let i = 0; i < this.winSize; i++) {
        this.outOverlap[i] += this.inBuf[bestPos + i] * this.hann[i] * 0.5;
      }

      // Emit one synthesis hop
      producedStretched.push(this.outOverlap.slice(0, this.synHop));

      // Shift overlap accumulator left by synHop
      this.outOverlap.copyWithin(0, this.synHop);
      this.outOverlap.fill(0, this.winSize - this.synHop);

      // Save natural continuation right after bestPos + synHop for next hop alignment
      const contStart = bestPos + this.synHop;
      if (contStart + this.matchLen <= this.inBuf.length) {
        this.prevCont.set(this.inBuf.subarray(contStart, contStart + this.matchLen));
        this.hasPrevCont = true;
      }

      this.inPos += analysisHop;
    }

    // Compact consumed input buffer while keeping lookback margin for searchRange
    const keepFrom = Math.max(0, Math.floor(this.inPos) - this.searchRange - 16);
    if (keepFrom > 1024) {
      this.inBuf = this.inBuf.slice(keepFrom);
      this.inPos -= keepFrom;
    }

    if (producedStretched.length === 0) {
      return new Float32Array(0);
    }

    // Concatenate newly stretched hops onto pending resample buffer
    const addedLen = producedStretched.length * this.synHop;
    const nextStretched = new Float32Array(this.stretchedBuf.length + addedLen);
    nextStretched.set(this.stretchedBuf, 0);
    let writeAt = this.stretchedBuf.length;
    for (const block of producedStretched) {
      nextStretched.set(block, writeAt);
      writeAt += block.length;
    }
    this.stretchedBuf = nextStretched;

    return this.drainResampled(stretch);
  }

  public flush(): Float32Array {
    if (Math.abs(this.pitchRatio - 1.0) < 0.01) {
      const rem = this.inBuf;
      this.reset();
      return rem;
    }
    const pad = new Float32Array(this.winSize + this.searchRange + 64);
    const tail = this.process(pad);
    this.reset();
    return tail;
  }

  private drainResampled(step: number): Float32Array {
    const usableEnd = this.stretchedBuf.length - 3;
    if (usableEnd <= 1 || this.resamplePos >= usableEnd) {
      return new Float32Array(0);
    }

    const estCount = Math.floor((usableEnd - this.resamplePos) / step) + 1;
    const out = new Float32Array(estCount);
    let outLen = 0;
    let pos = this.resamplePos;
    const buf = this.stretchedBuf;

    while (pos < usableEnd) {
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const i0 = Math.max(0, idx - 1);
      const p0 = buf[i0];
      const p1 = buf[idx];
      const p2 = buf[idx + 1];
      const p3 = buf[idx + 2];

      // 4-point Catmull-Rom cubic interpolation for clean anti-aliased timbre
      const a0 = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3;
      const a1 = p0 - 2.5 * p1 + 2 * p2 - 0.5 * p3;
      const a2 = -0.5 * p0 + 0.5 * p2;
      const a3 = p1;

      const sample = ((a0 * frac + a1) * frac + a2) * frac + a3;
      out[outLen++] = Math.max(-0.98, Math.min(0.98, sample));
      pos += step;
    }

    const consumedInt = Math.max(0, Math.floor(pos) - 1);
    if (consumedInt > 0) {
      this.stretchedBuf = this.stretchedBuf.slice(consumedInt);
      pos -= consumedInt;
    }
    this.resamplePos = pos;

    return outLen === out.length ? out : out.subarray(0, outLen);
  }
}
