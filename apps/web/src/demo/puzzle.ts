// A puzzle of the real catalogue, read at build time.
import file from '../../../api/content/puzzles/coeur-simple.json';
import { createBoard } from './board';

export const heartBoard = createBoard(file, 1);
