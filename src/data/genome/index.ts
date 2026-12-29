// The genome corpus, eagerly.
//
// Only code that runs at build time may import this module: the company pages, the JSON endpoint
// that emits one compiled document set per industry, /llms.txt, and the validator. **A script in
// the browser must not import it**: the industry-genomes spec forbids shipping six full genomes.

import type { AuthoredGenome } from '~/utils/genome-types';
import { ecommerce } from './ecommerce.genome';
import { healthcare } from './healthcare.genome';
import { ma } from './ma.genome';
import { security } from './security.genome';
import { financial } from './financial.genome';
import { professional } from './professional.genome';

// Order matches ~/data/industries. Two orderings of one set is a defect.
export const GENOME_SOURCES: AuthoredGenome[] = [ecommerce, healthcare, ma, security, financial, professional];

export const GENOME_BY_KEY = Object.fromEntries(GENOME_SOURCES.map((g) => [g.key, g]));
