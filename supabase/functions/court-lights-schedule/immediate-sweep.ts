export function shouldRequestImmediateLightSweep(input: {
  status: string;
  lightsRequested: boolean;
  startSec: number;
  endSec: number;
  nowSec: number;
}): boolean {
  return input.status === "active"
    && input.lightsRequested
    && input.startSec <= input.nowSec
    && input.endSec > input.nowSec;
}
