import { CategoryPack } from '../types';
import { slaDeflator } from './sla-deflator.rule';

export const CLEANING_PACK: CategoryPack = { category: 'LIMPEZA', rules: [slaDeflator] };
