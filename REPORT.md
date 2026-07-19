# OutputLens Technical Report & Codebase Analysis

## 1. Introduction & Executive Summary

### 1.1 Philosophy: Risk First, Probability Over Prediction
OutputLens (formerly Ocular) is a high-density, institutional-grade risk intelligence platform designed to revolutionize how serious investors evaluate capital deployment.

Unlike traditional platforms that cater to speculative trends through price forecasting, buy/sell recommendations, or copy trading, OutputLens operates under a strict **"Risk First"** philosophy. The core assumption is that future returns are highly uncertain and cannot be reliably predicted; therefore, investment decisions should be informed by understanding the complete probability distribution of potential outcomes, quantifying downside risks, and preparing for tail events.

### 1.2 Target Audience
OutputLens is built for active private investors, wealth professionals, portfolio managers, and risk-conscious market participants who demand institutional-quality quantitative analytics without the complexity or overhead of proprietary trading desks.

---

## 2. Platform & Application Architecture

### 2.1 The Three-Layer Intelligence Architecture
The technical foundation of OutputLens is structured around a decoupled three-layer system that enforces clear separations of concerns:

```
+-------------------------------------------------------------+
| LAYER 3: Qualitative Reasoning & AI Commentary              |
| (Supabase Edge Functions, Claude Agent, explanation hooks)  |
+-------------------------------------------------------------+
                              |
                              v
+-------------------------------------------------------------+
| LAYER 2: Statistical Adaptation & Regime Classification      |
| (Hidden Markov Models, HMM regime transitions, GARCH vols)  |
+-------------------------------------------------------------+
                              |
                              v
+-------------------------------------------------------------+
| LAYER 1: Core Mathematical & Stochastic Simulation Core     |
| (GBM, Regime-switched GBM, Mulberry32, Box-Muller, VaR/CVaR)|
+-------------------------------------------------------------+
```

1. **Layer 1: Core Mathematical Engine:** High-frequency, deterministic, and auditable financial mathematics. It executes Monte Carlo simulations, calculates Value at Risk (VaR), Conditional Value at Risk (CVaR/Expected Shortfall), and maximum drawdown statistics.
2. **Layer 2: Statistical Adaptation:** Adapts core parameters to changing market states. This layer features Hidden Markov Models (HMM) for regime detection (bull, neutral, bear, stress) and time-varying GARCH(1,1) volatility models.
3. **Layer 3: Qualitative Reasoning & AI Commentary:** Translates heavy mathematical outputs into natural, actionable prose. Powered by Supabase Edge Functions (e.g., `analyze-trade`, `claude-agent`) and LLMs, this layer explains the "why" and "what if" behind the quantitative metrics without doing any calculations itself.

### 2.2 Frontend Framework & State Management
- **Framework:** React with TypeScript, bundled via Vite.
- **Styling and UI:** Implements a premium, high-density "Quant-Tech" and "Institutional" aesthetic.
  - *Typography:* Headings use **Plus Jakarta Sans**, data-heavy displays utilize **IBM Plex Mono**, and general interfaces use **Inter**.
  - *Components:* Built on Radix UI primitives with Tailwind CSS, utilizing a semantic HSL palette defined in `tailwind.config.ts` and `src/index.css`.
- **State Management & Data Fetching:** Orchestrated via **TanStack Query** (`@tanstack/react-query`) for efficient server-state caching, invalidation, and background synchronization, combined with lightweight local Contexts (`AuthContext`, `LanguageContext`).
- **Hooks Architecture:** Custom hooks separate view components from underlying service queries:
  - `useTrade.tsx`: Interacts with trade simulation and quantitative analysis.
  - `usePortfolioAnalysis.tsx`: Orchestrates aggregate portfolio simulations.
  - `useMarketData.tsx`: Fetches real-time price indicators and volatility profiles.

---

## 3. Core Analysis Engine & Calculations

The authoritative mathematical logic is encapsulated under `src/lib/engine/`. It is deterministic, reproducible, and completely separated from presentation concerns.

### 3.1 Random Number Generation & Reproducibility
To support reliable backtesting and auditability, OutputLens uses a custom **Mulberry32** pseudo-random number generator (PRNG) combined with a **Box-Muller transform** (located in `src/lib/engine/utils/random.ts`). This guarantees fast, seedable, and perfectly reproducible standard normal distributions ($Z \sim N(0, 1)$), bypassing the non-deterministic `Math.random()`.

### 3.2 Stochastic Models
- **Geometric Brownian Motion (GBM):** Implemented in `src/lib/engine/stochastic/gbm.ts`. It models price evolution as:
  $$dS_t = \mu S_t dt + \sigma S_t dW_t$$
  Where drift ($\mu$) and volatility ($\sigma$) are constant.
- **GARCH(1,1) Volatility:** Implemented in `src/lib/engine/stochastic/garch.ts`. It models time-varying variance $\sigma^2_t$:
  $$\sigma^2_t = \omega + \alpha \epsilon^2_{t-1} + \beta \sigma^2_{t-1}$$
  Our implementation generates a full distribution of volatility paths and extracts the daily median path for simulation stability.
- **Regime-Switched GBM:** Implemented in `src/lib/engine/stochastic/regimeGbm.ts`. Dynamically adjusts drift and volatility based on active market regime states.

### 3.3 Regime Detection
Regime classification is handled by the HMM implementation in `src/lib/engine/regimes/hmm.ts`. It takes historical asset returns and classifies the current market state into one of four regimes:
- **Bull:** Strong upward trend, low volatility.
- **Neutral:** Mean-reverting range, average volatility.
- **Bear:** Downward trend, elevated volatility.
- **Stress:** Heavy selling, extreme volatility (crisis state).

### 3.4 Advanced Risk Metrics
- **Value at Risk (VaR):** Calculates potential losses at 90%, 95%, and 99% confidence levels (`src/lib/engine/risk/var.ts`).
- **Conditional Value at Risk (CVaR / Expected Shortfall):** Quantifies tail risk by taking the average return in the worst $(1 - \alpha)\%$ of outcomes (`src/lib/engine/risk/cvar.ts`).
- **Drawdown Analysis:** Computes simulated maximum drawdown depth and duration distributions (`src/lib/engine/risk/drawdown.ts`).

---

## 4. Database & Backend Architecture

OutputLens relies on Supabase for data persistence, authentication, and secure serverless computation.

### 4.1 Schema Overview & Migrations
The relational database layer is managed through structured Supabase SQL migrations under `supabase/migrations/`.
- **Profiles:** User identity mapping and billing telemetry.
- **Analysis History:** Persists full inputs and structured outputs of all quantitative runs, enabling historical analysis tracking without recalculated overhead.
- **Portfolios:** Tracks user-tracked assets, positions, and aggregate portfolio structures.

### 4.2 Edge Functions
The serverless computation layer is composed of TypeScript Edge Functions (located in `supabase/functions/`):
- `analyze-trade` & `analyze-asset-enhanced`: Core orchestration endpoints that calculate advanced risk metrics and invoke LLMs for commentary.
- `claude-agent` & `sentinel-ai`: Run advanced qualitative insights.
- `optimization-engine`: Performs portfolio optimizations.
- `mcp-simulation` & `mcp-portfolio`: Powers integration with Model Context Protocol (MCP) clients.

---

## 5. Monetization & Feature Gating

Monetization is built around subscription tiers tied to monthly compute allowances rather than simple access flags.

### 5.1 Tiers and Compute Budgets
Subscribers are mapped to four levels, each defined by their monthly budget in **Compute Units (CU)**:
- **Free:** 100 CU (runs 5,000-path GBM simulations; no GARCH or regime detection).
- **Starter:** 1,500 CU (runs 10,000-path GARCH simulations; allows regime detection).
- **Pro:** 5,000 CU (runs 10,000-path Regime-Switched GBM; enables jump diffusion).
- **Trader:** 15,000 CU (Full access, highest simulation capacity, and priority execution).

### 5.2 Server-Side Enforcement
The gating mechanism (orchestrated in `src/lib/billing/enforcement.ts` and `src/lib/billing/usageMeter.ts`) calculates the compute cost of each analytical run based on:
- Number of simulation paths
- Selected stochastic model (GBM vs. GARCH vs. Regime-Switched)
- Lookback periods and indicators activated

Usage is metered and decremented server-side, preventing frontend bypasses and ensuring platform cost sustainability.

---

## 6. Testing & Quality Assurance State

The codebase contains a testing structure integrated with **Vitest**:
- **Environment Setup:** `src/test/setup.ts` initializes the testing sandbox (mocking APIs like `window.matchMedia` and configuring `@testing-library/jest-dom`).
- **Mathematical Validation:** Designed to ensure that analytical modules (such as VaR and CVaR engines) return mathematically consistent values.
- **Integration Validation:** Verifies that API bindings and state transition handlers are robust.

---

## 7. Actionable Product Roadmap

The near-term roadmap aligned with OutputLens' institutional priorities:

| Target Timeline | Feature Name | Analytical Scope | Frontend Integration |
| :--- | :--- | :--- | :--- |
| **Q3** | Portfolio Optimizer | Mean-Variance / Black-Litterman optimization models | Dynamic frontier charts & asset weighting sliders |
| **Q3** | Risk Attribution | Contribution to Portfolio VaR & CVaR per asset | Breakdown lists and contribution radial charts |
| **Q4** | Options Risk Analysis | Black-Scholes-Merton and binomial models for implied vols & greeks | Option payoff charts & Greek sensitivity displays |
| **Q4** | Factor Exposure Analysis | Fama-French 3/5 factor regressions and style drifts | Multi-factor radar charts & historical drift plots |
