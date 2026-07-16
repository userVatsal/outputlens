# OutputLens Codebase Analysis Report

## Executive Summary
OutputLens is an institutional-grade risk intelligence platform for modern investors. It focuses on quantifying uncertainty and market risk using a probabilistic approach, avoiding price predictions or buy/sell signals. The system is built on a robust three-layer architecture and utilizes advanced stochastic modeling and AI-driven interpretation.

---

## 1. System Architecture
The project follows a **Three-Layer Intelligence Architecture**, ensuring a separation between deterministic calculations and qualitative interpretation:

- **Layer 1: Deterministic Math/Physics Core**: Implements standard financial models like Geometric Brownian Motion (GBM) and VaR calculations.
- **Layer 2: Statistical & ML Adaptation**: Handles market regime detection (HMM), GARCH volatility modeling, and regime-switched simulations.
- **Layer 3: Qualitative Reasoning/AI Commentary**: Interprets quantitative results using LLMs (via Supabase Edge Functions) to provide plain-English insights.

### Key Rules:
- Backend (Supabase/Edge Functions) is the source of truth for risk calculations.
- AI explains results but never performs calculations.
- No price predictions or directional signals are allowed.

---

## 2. Quantitative Analysis Engine
There is an ongoing migration from a legacy monolithic engine to a modular architecture.

### 2.1 Modular Engine (`src/lib/engine/`)
The new engine is organized into specific domains:
- `stochastic/`: GBM, GARCH(1,1), and Regime-Switched GBM.
- `regimes/`: HMM-based regime detection (Bull, Neutral, Bear, Stress).
- `risk/`: VaR, CVaR (Expected Shortfall), and Drawdown statistics.
- `scenarios/`: Modular scenario definitions.
- `utils/`: Seeded PRNG (Mulberry32) for reproducible simulations.

### 2.2 Legacy Engine (`src/lib/`)
- `scenarioEngine.ts`: Current production implementation of Monte Carlo GBM.
- `riskMetrics.ts`: Current production risk calculations.
- **Note**: `useTrade.tsx` currently relies on these legacy files, indicating a pending full migration to the modular engine.

---

## 3. Frontend & State Management
The frontend is a modern React application built with:
- **Framework**: Vite + React + TypeScript.
- **Package Manager**: Bun.
- **Styling**: Tailwind CSS + Shadcn UI (Radix UI).
- **Data Fetching**: TanStack Query (React Query) for async state.
- **State Management**: React Context (`TradeProvider`, `ProfileProvider`) for global application state.
- **Charts**: Recharts for Return Distribution and Scenario Probability visualizations.

---

## 4. Monetization & Enforcement
The platform uses a **Compute-Cost Model** for monetization:
- **Subscription Tiers**: Free, Starter, Pro, Trader.
- **Compute Budgets**: Tiers are assigned monthly 'compute units' (e.g., Free = 100, Pro = 2500).
- **Feature Gating**: Higher-tier models (GARCH, Regime-GBM) and features (Regime Detection) are restricted in `src/lib/billing/enforcement.ts`.
- **Backend Enforcement**: Plan limits and costs are validated server-side before execution.

---

## 5. AI & Neural Integration
- **Neural Database (`src/lib/neural/`)**: Implements regime embeddings and similarity searches to find historical market parallels.
- **Supabase Edge Functions**: Host complex logic like `analyze-trade`, `analyze-asset-enhanced`, and `sentinel-ai` for real-time monitoring.
- **AI Commentary**: Integrated via `AIExplanation.tsx` component, providing context-aware risk summaries.

---

## 6. Technical Debt & Observations
1. **Migration State**: The `useTrade.tsx` hook and other primary production paths still use legacy `scenarioEngine.ts` instead of the modular `src/lib/engine/`.
2. **Test Coverage**: While `vitest.config.ts` exists, there are currently no test files (`.test.ts`) in the `src/` directory, and the `src/test/engine/` directory is mentioned in memory but missing from the file tree.
3. **Internal GBM**: The `MonteCarloFanChart.tsx` component contains its own GBM implementation, duplicating logic found in the analysis engines.
4. **Rebranding**: The project has successfully transitioned from 'Ocular' to 'OutputLens'.

---

## 7. Future Roadmap (per AGENTS.md)
- **Q3**: Portfolio Optimizer, Risk Attribution, Enhanced Alerts.
- **Q4**: Options Risk Analysis, Factor Exposure, Multi-Asset Engine.
- **Long-Term**: Institutional reporting suite and team workspaces.
