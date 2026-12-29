import { describe, expect, it } from 'vitest';
import { findOrgConsistencyProblems, findStaleFigures, formatCount, formatMedian, medianOf } from './check-docs.mjs';

describe('check-docs helpers', () => {
  it('formats counts with thousands separators', () => {
    expect(formatCount(15982)).toBe('15,982');
    expect(formatCount(869150)).toBe('869,150');
    expect(formatCount(90)).toBe('90');
  });

  it('computes the median for odd and even samples', () => {
    expect(medianOf([5, 1, 3])).toBe(3);
    expect(medianOf([1, 2, 3, 4])).toBe(2.5);
    expect(medianOf([])).toBe(0);
    expect(formatMedian(37)).toBe('37');
    expect(formatMedian(2.5)).toBe('2.5');
  });

  it('flags exact test counts and bundle sizes but not ordinary prose', () => {
    expect(findStaleFigures('208 passing tests across 22 files')).not.toEqual([]);
    expect(findStaleFigures('the index chunk is 79.10 kB')).not.toEqual([]);
    expect(findStaleFigures('128 heroes, 24 actions, median 37 games')).toEqual([]);
    expect(findStaleFigures('267 unit tests')).not.toEqual([]);
    expect(findStaleFigures('tests: 267')).not.toEqual([]);
    expect(findStaleFigures('bundle is 1.2 MB')).not.toEqual([]);
  });

  it('enforces org consistency and rejects the old README form', () => {
    const readme = 'srcset="assets/brand/logo-dark.svg" src="assets/brand/logo-light.svg" alt="NaaB Smurf" width="520" Part of [NaaB Tech](https://github.com/NaaBTech)';
    const pkg = { author: 'NaaB Tech', repository: { url: 'https://github.com/NaaBTech/naab-smurf.git' } };
    expect(findOrgConsistencyProblems(readme, pkg, true)).toEqual([]);
    expect(findOrgConsistencyProblems('# NaaB Smurf', {}, false)).not.toEqual([]);
    expect(findOrgConsistencyProblems(readme.replace('width="520"', 'width="300"'), pkg, true)).not.toEqual([]);
  });
});
