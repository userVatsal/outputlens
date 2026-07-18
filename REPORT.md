# OutputLens Codebase Analysis & Technical Report

## 1. Executive Summary

**OutputLens** is an institutional-grade quantitative risk intelligence platform designed to help active investors, traders, and analysts evaluate downside risk and understand market uncertainty *before* capital is deployed. Under its "Risk First" philosophy, the platform strictly avoids speculative features such as price predictions, buy/sell signals, or gamified social trading patterns.

The codebase is written in TypeScript and built on a **Vite / React / Tailwind CSS / Shadcn UI** frontend, supported by a **Supabase** backend and edge function environment. A sophisticated, three-layer quantitative intelligence engine performs deterministic stochastic simulations (Monte Carlo), statistical model adaptation (GARCH, Hidden Markov Models), and qualitative AI commentaries.

---

## 2. Platform Architecture Mapping

The project follows a rigorous, decoupled architecture structured to keep frontend presentation strictly separated from quantitative calculation logic.

```
Frontend Presentation Layer (React, Tailwind, Shadcn, Recharts)
              ↓ ↑
Application Hooks / State (useTrade, usePortfolioAnalysis, TanStack Query)
              ↓ ↑
Supabase Integration Layer (Authentication, Edge Functions, Postgres DB)
              ↓ ↑
Central Analysis Engine (Layer 1 Deterministic Math & Layer 2 Statistical Modeling)
```

### The Three-Layer Intelligence Architecture

OutputLens implements a structured intelligence stack that separates absolute math from heuristic interpretation:

1. **Layer 1 (Deterministic Math/Physics Core):**
   * *Location:* Located in `src/lib/engine/risk/` (VaR, CVaR, Drawdown) and `src/lib/engine/stochastic/` (GBM simulation).
   * *Responsibility:* Implements highly optimized financial equations, generating return distributions, percentile thresholds, and drawdown pathways.
2. **Layer 2 (Statistical & ML Adaptation):**
   * *Location:* Located in `src/lib/engine/regimes/` (HMM regime detection) and `src/lib/engine/stochastic/garch.ts` (time-varying GARCH modeling).
   * *Responsibility:* Identifies underlying market states (bull, neutral, bear, stress) and adapts Layer 1 parameters dynamically to model volatility clustering and regime shifts.
3. **Layer 3 (Qualitative Reasoning / AI Commentary):**
   * *Location:* Located in `src/components/AIExplanation.tsx`, `useAIFeed.tsx`, and Supabase Edge Functions (such as `analyze-trade`).
   * *Responsibility:* Converts complex mathematical outputs into clean, human-readable qualitative briefings and analysis insights. It never overrides or recalculates risk metrics.

---

## 3. Legacy vs. Modular Engine Comparison

A key finding within the codebase is the co-existence of two analytical engines:

### 1. The Production Engine Hooks (Legacy Core)
* **Files:** `src/lib/scenarioEngine.ts` and `src/lib/riskMetrics.ts`
* **Status:** This is the current operational engine used by the production UI flows.
* **Integrations:** Both `src/hooks/useTrade.tsx` (for trade workspace simulations) and `src/hooks/usePortfolioAnalysis.tsx` (for portfolio batch metrics) depend directly on these files.
* **Algorithm:** Runs standard Geometric Brownian Motion (GBM) simulations using client-side mathematical routines, with linear interpolation for price-paths drawdown calculations.

### 2. The Modular Engine Core (Advanced Core)
* **Location:** `src/lib/engine/`
* **Status:** This is a modern, modularized system containing separate components for Hidden Markov Models, GARCH volatility clustering, and Regime-Switched GBM.
* **Integrations:** Used via the central coordinator in `src/lib/engine/index.ts`. Supports robust configurations customized for subscription tiers.
* **Unification Opportunity:** Future versions of the workspace (`useTrade`) and portfolio engine (`usePortfolioAnalysis`) can be migrated to utilize `runRiskEngine` from `src/lib/engine/index.ts` to natively leverage regime switching and GARCH simulations in production.

---

## 4. Quantitative Calculations & Models Deep Dive

The platform includes several highly specialized statistical models:

### 1. Geometric Brownian Motion (GBM)
GBM represents asset price dynamics under the stochastic differential equation:
$$\frac{dS_t}{S_t} = \mu dt + \sigma dW_t$$

* **Implementation:** `src/lib/engine/stochastic/gbm.ts` and `src/lib/scenarioEngine.ts`.
* **Randomness:** Uses a custom `Mulberry32` Pseudo-Random Number Generator (PRNG) coupled with a `Box-Muller` transform (in `src/lib/engine/utils/random.ts`) to ensure fast, deterministic, and fully reproducible simulations from a seed integer.
* **Path Generation:** Simulates daily asset prices over the specified time horizon, generating an array of terminal prices and percentage returns.

### 2. GARCH(1,1) Volatility Model
GARCH (Generalized Autoregressive Conditional Heteroskedasticity) models time-varying, clustering volatility:
$$\sigma_t^2 = \omega + \alpha \epsilon_{t-1}^2 + \beta \sigma_{t-1}^2$$

* **Implementation:** `src/lib/engine/stochastic/garch.ts`.
* **Fixes applied:** Solves the pathing bottleneck by executing a distribution of 500 GARCH simulations and returning the median path for expected volatility.
* **Integration:** Dynamically feeds the daily volatility path back into GARCH-enabled GBM simulations in `src/lib/engine/index.ts`.

### 3. Hidden Markov Model (HMM) Regime Detection
Classifies current market environments into four distinct regimes: `bull`, `neutral`, `bear`, or `stress`.
* **Implementation:** `src/lib/engine/regimes/hmm.ts`.
* **Signals utilized:** Trend strength, volatility state classification, rolling momentum (5-day vs. 15-day average), and rolling historical maximum drawdown.
* **Transition Matrix:** Uses a default prior transition matrix, blending with rolling empirical transition probabilities derived from historical return series windowing.

### 4. Value at Risk (VaR) & Expected Shortfall (CVaR)
* **Value at Risk (VaR):** Calculates the maximum expected loss at specified confidence percentiles (e.g., 90%, 95%, 99%).
  * *Formula:* $VaR_\alpha(X) = -\inf \{ x \in \mathbb{R} : P(X \le x) \ge 1 - \alpha \}$
  * *Implementation:* `src/lib/engine/risk/var.ts` and `src/lib/riskMetrics.ts`.
* **Conditional VaR / Expected Shortfall (CVaR):** The average loss within the worst-case tail.
  * *Formula:* $ES_\alpha(X) = \frac{1}{1-\alpha} \int_\alpha^1 VaR_u(X) du$
  * *Implementation:* `src/lib/engine/risk/cvar.ts` and `src/lib/riskMetrics.ts`.
  * *Tail Ratio:* Evaluates excess tail risk by calculating the $CVaR / VaR$ ratio. If the ratio exceeds 2.0, a "fat tails" risk warning is flagged.

### 5. Drawdown Analytics
* **Implementation:** `src/lib/engine/risk/drawdown.ts`.
* **Metrics:** Generates rolling peak-to-valley drawdown sequences for simulated paths, computing `maxDrawdown`, `avgMaxDrawdown`, and the probability of recovery (the percentage of paths that successfully break back above historical peaks despite suffering a drawdown).

---

## 5. Subscription & Monetization Model

OutputLens enforces subscription constraints through a tier-based billing model.

### 1. Subscription Tiers
Defined in the enforcement logic:
* **Free Tier:** Limited to basic models (**GBM** only), lower simulation paths (**5,000**), and has no regime detection or jump diffusion capabilities.
* **Starter Tier:** Unlocks **GARCH** models, higher simulation paths (**10,000**), and basic regime detection.
* **Pro & Trader Tiers:** Complete access to **Regime-Switched GBM**, full **HMM Regime Detection**, and **Jump Diffusion** models.

### 2. Compute-Cost Model
* **Mechanism:** Defined in `src/lib/billing/enforcement.ts` and `src/lib/engine/index.ts` (using `calculateComputeCost`).
* **Enforcement:** Each tier is assigned a monthly compute budget (measured in "compute units"). Every simulation consumes units proportional to its complexity (number of paths, model type, regime classification depth). Insufficient compute balance blocks the execution of premium calculations.

---

## 6. Core UI/UX Aesthetics & Design Standards

OutputLens adheres to a premium, institutional look and feel matching its quantitative philosophy.

* **Design Aesthetic:** "Quant-Tech" and "Institutional" focused. Emphasizes clean tables, high-density KPI grids, and charts rather than promotional designs or emoji-heavy dashboards.
* **Typography Standards:**
  * *Headings:* **Plus Jakarta Sans** (clean, modern geometric sans-serif)
  * *Data Elements:* **IBM Plex Mono** (institutional monospaced typography for prices, percentages, and matrix outputs)
  * *General UI Elements:* **Inter** (highly legible sans-serif)
* **Color Palette:** Custom semantic HSL tailwind colors:
  * *Bullish / Upward movement:* Green-hued indicators (`--bullish`)
  * *Bearish / Downward risk:* Red-hued indicators (`--bearish`)
  * *Caution / Tail Risk:* Yellow/Orange-hued alerts (`--caution`)
  * *Backgrounds:* Sleek glassmorphism gradients utilizing modern background cards (`glass-card`).

---

## 7. Current Project Status & Technical Recommendations

### 1. Test Suite Status
* **Findings:** The project is pre-configured with **Vitest** (via `vitest.config.ts` and `tsconfig.json`) and has testing setups in `src/test/setup.ts`. However, there are currently **no actual test files** (.test.ts or .spec.ts) present in the workspace.
* **Recommendation:** Set up baseline tests for the core Layer 1 math functions (`src/lib/engine/risk/var.ts`, `cvar.ts`) and ensure GARCH distribution calculations are thoroughly validated against standard distributions.

### 2. Modular Engine Integration
* **Recommendation:** Progressively transition `useTrade` and `usePortfolioAnalysis` hooks from legacy client-side simulation files to the unified `runRiskEngine` service in `src/lib/engine/`. This will consolidate calculating logic, enforce subscription bounds reliably, and allow workspace users to access GARCH and HMM capabilities seamlessly.

### 3. Backend Caching
* **Recommendation:** Since Monte Carlo simulations are computationally intensive, cache results for identical assets, horizons, and directions over a short window (e.g., 1 hour) to reduce Supabase processing load and optimize compute budgets.
