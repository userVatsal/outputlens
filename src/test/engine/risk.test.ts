import { describe, it, expect } from 'vitest';
import { calculateVaR } from '../../lib/engine/risk/var';

describe('Value at Risk (VaR) Calculation', () => {
  it('should correctly calculate VaR for normal returns distribution', () => {
    // Standard returns centered around -1%
    const returns = [-10, -5, -2, 0, 1, 3, 5, 10];
    const var95 = calculateVaR(returns, 0.95);

    expect(var95).toBeGreaterThanOrEqual(0);
  });

  it('should return 0 for empty returns array', () => {
    expect(calculateVaR([])).toBe(0);
  });
});
