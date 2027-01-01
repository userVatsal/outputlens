import { describe, expect, it } from "vitest";
import { runRiskEngine, validateEngineAccess, type EngineConfig } from "../index";
import { detectRegime } from "../regimes/hmm";
import { calculateCVaR } from "../risk/cvar";
import { calculateParametricVaR, calculateVaR } from "../risk/var";
import { runGARCH } from "../stochastic/garch";
import { runGBM } from "../stochastic/gbm";
import { runRegimeGBM } from "../stochastic/regimeGbm";

const YEAR = 252;

describe("price simulation", () => {
  it("gives the same answer for the same seed", () => {
    const p = { currentPrice: 100, volatility: 20, holdingPeriodDays: 20, paths: 500, seed: 7 };
    expect(runGBM(p).returns).toEqual(runGBM(p).returns);
  });

  it("has no built-in profit when drift is zero", () => {
    const r = runGBM({ currentPrice: 100, volatility: 20, holdingPeriodDays: 20, paths: 20000, seed: 1 });
    expect(Math.abs(r.meanReturn)).toBeLessThan(0.2);
  });

  it("matches the volatility it was given", () => {
    const r = runGBM({ currentPrice: 100, volatility: 20, holdingPeriodDays: 21, paths: 20000, seed: 2 });
    expect(r.stdDev).toBeCloseTo(20 * Math.sqrt(21 / YEAR), 0);
  });
});

describe("market regimes", () => {
  // Regression: a 15% yearly drift was passed on as 15.0, which is 1,500% a year.
  it.each([["bull", 15], ["neutral", 7], ["bear", -10], ["stress", -25]] as const)(
    "%s drifts by about %i%% over a year",
    (regime, drift) => {
      const r = runRegimeGBM({ currentPrice: 100, currentRegime: regime, holdingPeriodDays: YEAR, paths: 8000, seed: 3 });
      const expected = (Math.exp(drift / 100) - 1) * 100;
      expect(Math.abs(r.meanReturn - expected)).toBeLessThan(2.5);
    },
  );

  it("returns probabilities that add up to one", () => {
    const returns = Array.from({ length: 120 }, (_, i) => Math.sin(i) * 1.2);
    const p = detectRegime({ returns }).regimeProbabilities;
    expect(Object.values(p).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });
});

describe("GARCH volatility", () => {
  it("stays near its starting level on average", () => {
    const r = runGARCH({ currentVolatility: 20, alpha: 0.1, beta: 0.85, holdingPeriodDays: 30, paths: 3000, seed: 4 });
    expect(r.meanFinalVolatility).toBeGreaterThan(17);
    expect(r.meanFinalVolatility).toBeLessThan(21);
  });
});

describe("loss measures", () => {
  const returns = Array.from({ length: 101 }, (_, i) => i - 50); // -50 … 50

  it("finds the 95% worst case", () => expect(calculateVaR(returns, 0.95)).toBeCloseTo(45, 6));
  it("averages the tail beyond it", () => expect(calculateCVaR(returns, 0.95)).toBeCloseTo(48, 6));
  it("agrees with the textbook formula", () => expect(calculateParametricVaR(0, 10, 0.95)).toBeCloseTo(16.45, 6));
  it("reports no loss when every outcome is a gain", () => expect(calculateVaR([1, 2, 3], 0.95)).toBeCloseTo(0, 9));
});

describe("whole engine", () => {
  const config: EngineConfig = { paths: 2000, stochasticModel: "garch", regimeDetection: false, jumpDiffusion: false, seed: 5 };

  it("keeps the risk numbers consistent with each other", () => {
    const { riskMetrics: m } = runRiskEngine({ currentPrice: 100, volatility: 25, holdingPeriodDays: 20 }, config);
    expect(m.probabilityOfLoss + m.probabilityOfProfit).toBeCloseTo(1, 9);
    expect(m.var.var99).toBeGreaterThan(m.var.var95);
    expect(m.cvar.cvar95).toBeGreaterThan(m.var.var95);
  });

  it("stops the free plan using paid models", () => {
    expect(validateEngineAccess(config, "free").valid).toBe(false);
    expect(validateEngineAccess(config, "starter").valid).toBe(true);
  });
});
