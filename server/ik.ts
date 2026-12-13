// Eén gebruiker op deze computer, zonder login. De naam komt in het logboek en als opsteller op een tracéplan.
import type { Gebruiker } from '../src/core/trace/types';
import { instelling } from './tracedb';

export const NAAM_STANDAARD = { naam: 'Eigen gebruik' };
export const ik = (): Gebruiker => ({ id: 'lokaal', naam: instelling('gebruiker', NAAM_STANDAARD).naam });
