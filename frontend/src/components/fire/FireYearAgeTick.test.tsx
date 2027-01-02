import { describe, it, expect } from 'vitest';
import { render, screen } from '@/test/render';
import { FireYearAgeTick } from './FireYearAgeTick';

describe('FireYearAgeTick', () => {
  it("shows the oldest person's age under the year", () => {
    render(
      <svg>
        <FireYearAgeTick x={10} y={10} payload={{ value: 2040 }} retireYear={2035} retireAge={50} />
      </svg>,
    );
    expect(screen.getByText('2040')).toBeInTheDocument();
    expect(screen.getByText('Age 55')).toBeInTheDocument();
  });
});
