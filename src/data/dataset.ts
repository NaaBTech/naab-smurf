import datasetJson from './generated/dataset.json';
import type { DatasetInfo } from '../domain/types';

/**
 * Homepage-safe slice of the dataset.
 *
 * Keeping the version stamp in its own module means the initial route can read
 * the patch, counts and dates without pulling heroes, matchups, meta or the
 * analysis engine into the first JavaScript chunk.
 */
export const DATASET = datasetJson as DatasetInfo;
