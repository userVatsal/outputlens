# OutputLens: Technical & Architectural Analysis Report

## 1. Core Philosophy: "Risk First"
OutputLens is built on the fundamental principle that **understanding uncertainty is more valuable than predicting outcomes.** The codebase strictly adheres to a "Probability over Prediction" model, explicitly forbidding the generation of price targets, buy/sell signals, or directional forecasts.

## 2. Three-Layer Intelligence Architecture
The system is organized into a highly structured three-layer stack, reflecting an institutional-grade approach to risk intelligence:

### **Layer 1: Deterministic Math & Physics (The Core)**
*   **Stochastic Engine (`src/lib/engine/stochastic/`)**: Implements multiple simulation models including Geometric Brownian Motion (GBM), GARCH (1,1) for time-varying volatility, and Regime-Switched GBM.
*   **Risk Metrics (`src/lib/engine/risk/`)**: Calculates institutional risk standards including Value at Risk (VaR), Expected Shortfall (CVaR), and Maximum Drawdown across 10,000+ Monte Carlo paths.
*   **Scenario Transformers (`src/lib/engine/scenarios/`)**: Modifies model *parameters* (inputs) rather than outputs, simulating market shocks (volatility spikes, liquidity crises, rate shocks) at the structural level.

### **Layer 2: Statistical & ML Adaptation**
*   **Regime Detection (`src/lib/engine/regimes/`)**: Uses Hidden Markov Models (HMM) to classify market states into 'bull', 'neutral', 'bear', or 'stress' based on rolling returns, volatility, and momentum.
*   **Neural Database (`src/lib/neural/`)**: Implements an embedding-based similarity search (8-dimensional vectors) to find historical analogs. It compares the current market profile against historical regimes to provide factual context (e.g., "conditions are 92% similar to Q1 2020").

### **Layer 3: Qualitative Reasoning (The AI Layer)**
*   **AI Interpretation**: LLMs are used strictly as an *interpretation layer*. They consume the deterministic outputs from Layers 1 and 2 and translate them into human-readable risk commentary.
*   **Server-Side Logic**: AI analysis is handled via Supabase Edge Functions (`supabase/functions/analyze-trade/`) to ensure security, server-side tier enforcement, and consistent prompt engineering.

## 3. Engineering Implementation

### **Frontend Architecture**
*   **Stack**: React 18, Vite, TypeScript, Tailwind CSS, and Radix UI (Shadcn/UI).
*   **Modular Workspace**: The workspace (`src/pages/Workspace.tsx`) is composed of specialized risk components (e.g., `MonteCarloFanChart`, `TailRiskPanel`, `ScenarioRegimeCards`) designed for high data density and professional clarity.
*   **State Management**: Heavy reliance on custom hooks (e.g., `useTrade`, `useMarketData`, `useUsage`) to separate UI concerns from business logic.

### **Monetization & Enforcement**
*   **Compute-Based Model (`src/lib/billing/`)**: Internal cost is measured in "compute units" based on the complexity of the operation (e.g., number of paths, ML model used).
*   **Tiered Gating**: A strict subscription hierarchy (Free, Starter, Pro, Trader) is enforced server-side. Features like Regime-Switched GBM and Neural Similarity Search are gated at the engine level (`src/lib/engine/index.ts`).

### **Backend & Infrastructure**
*   **Supabase Integration**: Centralized usage of Supabase for authentication, PostgreSQL persistence, and Edge Functions.
*   **Market Data Pipeline**: Real-time price and volatility fetching with fallback mechanisms for data quality assurance.

## 4. Observations & Recommendations

*   **Architectural Transition**: There is evidence of a transition from a legacy monolithic engine (`src/lib/scenarioEngine.ts`) to the modular `src/lib/engine/` architecture. Some components still reference the older implementation, which presents a refactoring opportunity.
*   **Test Coverage**: While `vitest` and `jsdom` are configured in `package.json`, there is currently a lack of unit tests within the `src/` directory. Implementing tests for the core math in `src/lib/engine/` is recommended for long-term reliability.
*   **AI Guardrails**: The prompt engineering for Layer 3 is exceptionally robust, with strict system instructions preventing the AI from generating its own numbers or predictions, maintaining the integrity of the "Risk First" philosophy.
